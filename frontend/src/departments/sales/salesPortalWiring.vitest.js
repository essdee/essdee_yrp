// @vitest-environment jsdom
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { createPinia, setActivePinia } from "pinia"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, defineComponent, h, nextTick } from "vue"
import { createMemoryHistory, createRouter, RouterView, useRouter } from "vue-router"

import { call } from "@/api/client"
import { startWebSessionManager } from "@/auth/session-manager"
import { ppoReport } from "@/config/reports/stock"
import { stockWorkspace } from "@/config/workspaces/stock"
import { getFusionPath } from "@/router/fusion-paths"
import { routes as partnerRoutes } from "@/router/routes"
import {
	createPortalRouterProxy,
	fromSalesRouteName,
	resolvePortalLocation,
	toSalesRouteName,
} from "@/router/sales-route-names"
import { useBootStore } from "@/stores/boot"
import { useSessionStore } from "@/stores/session"
import { PORTAL_CONTAINER_ID, portalTarget } from "@/utils/portal-target"
import { ensurePartnerBoot, isPartnerInstalled, resetPartnerBootForTests } from "./portalBoot.js"
import { getPermittedPortalCardKeys, guardSalesPortalRoute } from "./portalGuard.js"
import SalesPortalShell from "./SalesPortalShell.vue"
import { SALES_PORTAL_ROUTES } from "./salesPortalRoutes.js"

function flattenNames(routeList, out = new Map()) {
	for (const route of routeList) {
		if (route.name) out.set(route.name, route)
		if (Array.isArray(route.children)) flattenNames(route.children, out)
	}
	return out
}

function makeBootPayload(overrides = {}) {
	return {
		site_name: "newfeat.site",
		user: "sales@example.com",
		full_name: "Sales User",
		is_guest: false,
		developer_mode: false,
		csrf_token: "boot-csrf-123",
		branding: { app_name: "Essdee", app_logo: "", banner_image: "", splash_image: "", favicon: "" },
		permissions: {
			"YRP Sales Order": { read: true, create: true, write: true },
			"YRP Delivery Note": { read: true },
			"SD YRP Fabric Bill": { read: true },
		},
		reports: [],
		is_internal: true,
		default_stock_warehouse: "Main Warehouse",
		policy: [
			"pages.orders",
			"navigation.orders",
			"components.orderTabs.operations",
			"pages.orderProcess",
			"pages.packingSlips",
		],
		landing: "/orders",
		roles: ["Sales User"],
		print_css: "",
		socket: null,
		link_title_doctypes: [],
		has_news_letters: false,
		can_open_relay: false,
		...overrides,
	}
}

describe("Sales portal wiring inside /web", () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		resetPartnerBootForTests()
		window.csrf_token = "initial-web-csrf"
		window.frappe = { csrf_token: "initial-web-csrf", boot: { partner_installed: true } }
	})

	afterEach(() => {
		vi.restoreAllMocks()
		document.body.innerHTML = ""
	})

	it("registers every partner route under /sales with sales- prefix (dropping only login/home/not-found)", () => {
		const partnerMap = flattenNames(partnerRoutes)
		const salesMap = flattenNames(SALES_PORTAL_ROUTES)
		const dropped = new Set(["login", "home", "not-found"])

		for (const [name, route] of partnerMap.entries()) {
			if (dropped.has(name)) continue
			const prefixed = toSalesRouteName(name)
			const registered = salesMap.get(prefixed)
			expect(registered, `missing route ${prefixed} for partner route ${name}`).toBeDefined()
			expect(registered.path).toBe(route.path)
		}
	})

	it("bijectively prefixes and unprefixes route names, including names already starting with sales-", () => {
		for (const name of ["orders", "accounts", "order-process", "sales-representative", "sales-partner-new", "sales-person-edit", "fabric-bills", "audit"]) {
			const prefixed = toSalesRouteName(name)
			expect(prefixed).toBe(`sales-${name}`)
			expect(fromSalesRouteName(prefixed)).toBe(name)
			expect(fromSalesRouteName(name)).toBe(name)
		}
		expect(toSalesRouteName("home")).toBe("sales")
		expect(fromSalesRouteName("sales")).toBe("home")
	})

	it("resolves root-relative partner paths and route names inside /sales", () => {
		expect(resolvePortalLocation("/accounts")).toBe("/sales/accounts")
		expect(resolvePortalLocation("/orders?tab=pending")).toBe("/sales/orders?tab=pending")
		expect(resolvePortalLocation("/")).toBe("/sales")
		expect(resolvePortalLocation("/sales/orders")).toBe("/sales/orders")
		expect(resolvePortalLocation({ name: "accounts", query: { tab: "collection" } })).toEqual({ name: "sales-accounts", query: { tab: "collection" } })
		expect(resolvePortalLocation({ name: "order-process" })).toEqual({ name: "sales-order-process" })
		expect(resolvePortalLocation({ name: "home" })).toEqual({ name: "sales" })
		expect(resolvePortalLocation({ path: "/stock/entries/SE-1" })).toEqual({ path: "/sales/stock/entries/SE-1" })
	})

	it("maps /sales routes back to Fusion paths for News Letters", () => {
		expect(getFusionPath({ name: "sales-orders", path: "/sales/orders", params: {}, query: {} })).toBe("/orders")
		expect(getFusionPath({ name: "sales-order-new", path: "/sales/orders/new", params: {}, query: {} })).toBe("/orders/new-order")
		expect(getFusionPath({ name: "sales-order-edit", path: "/sales/orders/SO-1/edit", params: { name: "SO-1" }, query: {} })).toBe("/orderedit/SO-1")
		expect(getFusionPath({ name: "sales-packing-slips-detail", path: "/sales/packing-slips/PS-1", params: { name: "PS-1" }, query: {} })).toBe("/packing-slips")
	})

	it("hides partner cards and never calls get_boot when essdee_yrp_partner is not installed", async () => {
		window.frappe.boot.partner_installed = false
		const fetchSpy = vi.spyOn(globalThis, "fetch")

		expect(isPartnerInstalled()).toBe(false)
		expect(await ensurePartnerBoot()).toBeNull()
		expect([...(await getPermittedPortalCardKeys())]).toEqual([])
		expect(fetchSpy).not.toHaveBeenCalled()

		const result = await guardSalesPortalRoute({ path: "/sales/orders", meta: { salesPortal: true }, matched: [] })
		expect(result).toEqual({ path: "/sales", replace: true })
	})

	it("lazily fetches partner boot once, shares CSRF token with window.csrf_token, and filters cards by partner policy", async () => {
		const payload = makeBootPayload()
		const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue({
			ok: true,
			status: 200,
			headers: new Headers(),
			json: async () => ({ message: payload }),
		})

		const [b1, b2] = await Promise.all([ensurePartnerBoot(), ensurePartnerBoot()])
		expect(fetchSpy).toHaveBeenCalledTimes(1)
		expect(fetchSpy.mock.calls[0][0]).toBe("/api/method/essdee_yrp_partner.api.boot.get_boot")
		expect(b1).toBe(b2)
		expect(useBootStore().csrfToken).toBe("boot-csrf-123")
		expect(window.csrf_token).toBe("boot-csrf-123")
		expect(window.frappe.csrf_token).toBe("boot-csrf-123")
		expect(useSessionStore().isLoggedIn).toBe(true)

		const keys = await getPermittedPortalCardKeys()
		expect(keys.has("orders")).toBe(true)
		expect(keys.has("order_process")).toBe(true)
		expect(keys.has("packing_slips")).toBe(true)
		expect(keys.has("fabric_bills")).toBe(false)
		expect(keys.has("distributor_stock")).toBe(false)
		expect(keys.has("whatsapp_dashboard")).toBe(false)
	})

	it("redirects session expiry to /login?redirect-to=<current url>", async () => {
		const assigned = []
		startWebSessionManager((url) => assigned.push(url))
		useSessionStore().signIn({ user: "sales@example.com", csrf_token: "tok" })
		vi.spyOn(globalThis, "fetch").mockResolvedValue({
			ok: false,
			status: 401,
			headers: new Headers(),
			json: async () => ({ exc_type: "SessionExpired" }),
		})

		await expect(call("essdee_yrp_partner.api.orders.get_pending_orders")).rejects.toMatchObject({ isSessionExpired: true })
		expect(assigned).toHaveLength(1)
		expect(assigned[0]).toMatch(/^\/login\?redirect-to=/)
	})

	it("renames the partner PPO Report label to PPO Projection", () => {
		const tab = stockWorkspace.tabs.find((t) => t.key === "ppo-report")
		expect(tab.label).toBe("PPO Projection")
		expect(ppoReport.label).toBe("PPO Projection")
		expect(ppoReport.filterTitle).toBe("PPO Projection Filters")
	})

	it("scopes Tailwind v4 without global preflight and maps colour tokens to --erp-* in light and dark", () => {
		const css = readFileSync(resolve(process.cwd(), "src/departments/sales/portal/styles/web-portal.css"), "utf8")
		expect(css).not.toContain('@import "tailwindcss";')
		expect(css).not.toContain('@import "tailwindcss/preflight.css"')
		expect(css).toContain('@import "tailwindcss/theme.css" layer(theme);')
		expect(css).toContain('@import "tailwindcss/utilities.css" layer(utilities) source("../");')
		expect(css).not.toMatch(/^:root\s*\{/m)
		expect(css).toContain(".sales-portal {")
		expect(css).toContain("--canvas: var(--erp-canvas);")
		expect(css).toContain("--accent: var(--erp-accent);")
		expect(css).toContain("--surface-cards: var(--erp-surface);")
		expect(css).toContain(":root.erp-dark .sales-portal")
		expect(css).toContain(':root[data-theme="dark"] .sales-portal')
		// Pseudo-elements are invalid inside :where() and get stripped by LightningCSS.
		expect(css).not.toMatch(/:where\([^)]*::(?:before|after)/)
		expect(css).toContain(".sales-portal *,\n\t.sales-portal *::before,\n\t.sales-portal *::after")
	})

	it("provides a portal router proxy and scoped pop-up container inside SalesPortalShell", async () => {
		const payload = makeBootPayload()
		vi.spyOn(globalThis, "fetch").mockResolvedValue({
			ok: true,
			status: 200,
			headers: new Headers(),
			json: async () => ({ message: payload }),
		})

		let childRouter = null
		const Probe = defineComponent({
			setup() {
				childRouter = useRouter()
				return () => h("div", { "data-probe": "ok" }, "ok")
			},
		})

		const router = createRouter({
			history: createMemoryHistory("/web/"),
			routes: [
				{ path: "/sales", name: "sales", component: { render: () => h("div", "launcher") } },
				{ path: "/accounts", name: "accounts", component: { render: () => h("div", "erp accounts") } },
				{
					path: "/sales",
					component: SalesPortalShell,
					meta: { salesPortal: true },
					children: [
						{ path: "orders", name: "sales-orders", component: Probe, meta: { salesPortal: true } },
						{ path: "orders/new", name: "sales-order-new", component: Probe, meta: { salesPortal: true } },
						{ path: "orders/:name/edit", name: "sales-order-edit", component: Probe, meta: { salesPortal: true } },
						{ path: "order-process", name: "sales-order-process", component: Probe, meta: { salesPortal: true } },
						{ path: "packing-slips", name: "sales-packing-slips", component: Probe, meta: { salesPortal: true } },
						{ path: "accounts", name: "sales-accounts", component: Probe, meta: { salesPortal: true } },
					],
				},
			],
		})

		await router.push("/sales/orders")
		await router.isReady()

		const host = document.createElement("div")
		document.body.append(host)
		const app = createApp({ render: () => h(RouterView) })
		app.use(createPinia())
		app.use(router)
		app.mount(host)

		await vi.waitFor(() => expect(childRouter).not.toBeNull())
		await nextTick()

		// Scoped pop-up container is mounted in body with .sales-portal class
		const popupEl = document.getElementById(PORTAL_CONTAINER_ID)
		expect(popupEl).not.toBeNull()
		expect(popupEl.classList.contains("sales-portal")).toBe(true)
		expect(portalTarget.value).toBe(popupEl)

		// Portal proxy routes bare partner names into /sales/* without breaking /web/accounts outside
		expect(childRouter.resolve({ name: "order-new" }).path).toBe("/sales/orders/new")
		expect(childRouter.resolve({ name: "order-edit", params: { name: "SO-1" } }).path).toBe("/sales/orders/SO-1/edit")
		expect(childRouter.resolve({ name: "order-process" }).path).toBe("/sales/order-process")
		expect(childRouter.resolve({ name: "packing-slips" }).path).toBe("/sales/packing-slips")
		expect(childRouter.resolve({ name: "accounts" }).path).toBe("/sales/accounts")
		expect(router.resolve({ name: "accounts" }).path).toBe("/accounts")

		// Direct proxy check for Orders -> Process Order -> Packing Slips navigation
		const proxy = createPortalRouterProxy(router)
		await proxy.push({ name: "order-process" })
		expect(router.currentRoute.value.path).toBe("/sales/order-process")
		await proxy.replace({ name: "packing-slips" })
		expect(router.currentRoute.value.path).toBe("/sales/packing-slips")

		app.unmount()
		expect(portalTarget.value).toBeUndefined()
	})
})
