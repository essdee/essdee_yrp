// @vitest-environment jsdom
import { readFileSync } from "node:fs"
import { resolve } from "node:path"
import { createPinia, setActivePinia } from "pinia"
import PrimeVue from "primevue/config"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, defineComponent, h, nextTick, onBeforeUnmount, onMounted } from "vue"
import { createMemoryHistory, createRouter, RouterView, useRouter } from "vue-router"

import { call } from "@/api/client"
import { startWebSessionManager } from "@/auth/session-manager"
import { CREDIT_NOTE_ACTION } from "@/config/lists/return-goods"
import { ppoReport } from "@/config/reports/stock"
import { stockWorkspace } from "@/config/workspaces/stock"
import { canAccess } from "@/permissions"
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
import { SALES_DENSITY_STORAGE_KEY, salesPortalDensity, setSalesPortalDensity } from "./portalDensity.js"
import { PORTAL_NAV_ACCESS, PORTAL_ROUTE_ACCESS } from "virtual:sales-portal-access"
import { getPermittedPortalCardKeys as getLightPortalCardKeys, getPermittedPortalNavItems } from "./portalCards.js"
import { getPermittedPortalCardKeys, guardSalesPortalRoute } from "./portalGuard.js"
import {
	beginPrefetchNavigation,
	finishPrefetchNavigation,
	hasCountPrefetch,
	hasListPrefetch,
	invalidatePrefetches,
	resetPrefetchStateForTests,
	seedCountPrefetch,
	seedListPrefetch,
	takeCountPrefetch,
	takeListPrefetch,
} from "./portalListPrefetch.js"
import SalesBottomNav from "./SalesBottomNav.vue"
import SalesPortalShell from "./SalesPortalShell.vue"
import { SALES_PORTAL_ROUTES } from "./salesPortalRoutes.js"
import { SALES_PORTAL_CARDS } from "./salesPortalViews.js"
import WorkspaceLauncher from "../../components/common/WorkspaceLauncher.vue"
import CollapsibleNavList from "../../components/navigation/CollapsibleNavList.vue"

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
		expect(css).toContain("--accent: var(--erp-accent-700);")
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
		app.use(PrimeVue)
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

	it("matches partner guard allow/deny for EVERY partner route, redirect, and alias (including return_goods/credit_note/:name)", async () => {
		const Dummy = { render: () => h("div") }
		const stubComponents = (list) =>
			list.map((route) => ({
				...route,
				...(route.component ? { component: Dummy } : {}),
				...(Array.isArray(route.children) ? { children: stubComponents(route.children) } : {}),
			}))

		const partnerRouter = createRouter({ history: createMemoryHistory("/partner/"), routes: stubComponents(partnerRoutes) })
		partnerRouter.beforeEach((to) => {
			if (to.meta.public) return true
			if (to.redirectedFrom && !canAccess(to.redirectedFrom)) return { name: "access-denied", replace: true }
			if (!canAccess(to)) return { name: "access-denied", replace: true }
			return true
		})

		const webRouter = createRouter({
			history: createMemoryHistory("/web/"),
			routes: [
				{ path: "/sales", name: "sales", component: Dummy },
				...stubComponents(SALES_PORTAL_ROUTES),
			],
		})
		webRouter.beforeEach(guardSalesPortalRoute)

		const joinPath = (base, seg) => {
			if (seg.startsWith("/")) return seg
			const cleanBase = base.replace(/\/+$/, "")
			const cleanSeg = seg.replace(/^\/+/, "")
			return cleanSeg ? `${cleanBase}/${cleanSeg}` : cleanBase || "/"
		}
		const samplePath = (pattern) =>
			pattern
				.replace(/:name\b/g, "RG-2526-0003")
				.replace(/:supplier\b/g, "SUP-1")
				.replace(/:location\b/g, "LOC-1")
				.replace(/:groupId\b/g, "1")
				.replace(/:reportId\b/g, "1")

		const concretePaths = []
		const walk = (list, base = "") => {
			for (const route of list) {
				if (["login", "home", "not-found"].includes(route.name)) continue
				const full = joinPath(base, route.path || "")
				const aliases = route.alias ? (Array.isArray(route.alias) ? route.alias : [route.alias]) : []
				const isShellRoot = route.path === "/" && Array.isArray(route.children)
				if (!isShellRoot) {
					concretePaths.push(samplePath(full))
					for (const alias of aliases) {
						concretePaths.push(samplePath(alias.startsWith("/") ? alias : joinPath(base, alias)))
					}
				}
				if (Array.isArray(route.children)) walk(route.children, full)
			}
		}
		walk(partnerRoutes)
		expect(concretePaths.length).toBeGreaterThan(70)

		const roleScenarios = [
			{
				label: "Sales User",
				payload: makeBootPayload({
					roles: ["Sales User"],
					policy: [
						"pages.orders",
						"pages.orderProcess",
						"pages.packingSlips",
						"pages.returnGoods",
						"routePolicies.orderCreate",
						"routePolicies.orderEdit",
						"routePolicies.orderDetail",
						"routePolicies.returnGoodsCreate",
						"routePolicies.returnGoodsEdit",
						"routePolicies.returnGoodsDetail",
					],
					permissions: {
						"YRP Sales Order": { read: true },
						"YRP Delivery Note": { read: true },
						"EYP Return Goods": { read: true, create: true, write: true },
					},
				}),
			},
			{
				label: "Fabric User",
				payload: makeBootPayload({
					roles: ["Fabric User"],
					policy: ["pages.fabricBills"],
					permissions: { "SD YRP Fabric Bill": { read: true, create: true, write: true } },
				}),
			},
			{
				label: "Relay User",
				payload: makeBootPayload({
					roles: ["Relay Communication User"],
					policy: [],
					can_open_relay: true,
					permissions: {},
				}),
			},
			{
				label: "System Manager",
				payload: makeBootPayload({
					roles: ["System Manager"],
					policy: [
						"pages.orders",
						"pages.orderProcess",
						"pages.packingSlips",
						"pages.stock",
						"pages.returnGoods",
						"pages.accounts",
						"pages.supplier",
						"pages.agent",
						"pages.salesRepresentative",
						"pages.distributorStock",
						"pages.masters",
						"pages.scheme",
						"pages.merchandiser",
						"pages.audit",
						"routePolicies.orderCreate",
						"routePolicies.orderEdit",
						"routePolicies.orderDetail",
						"routePolicies.stockCreate",
						"routePolicies.packingSlipEdit",
						"routePolicies.packingSlipCarton",
						"routePolicies.returnGoodsCreate",
						"routePolicies.returnGoodsEdit",
						"routePolicies.returnGoodsDetail",
						"routePolicies.returnGoodsCreditNote",
						"routePolicies.merchandiserCreate",
						"routePolicies.merchandiserEdit",
						"routePolicies.auditInventoryCreate",
						"components.masterTabs.schemes",
						"components.masterActions.createCustomer",
						"components.masterActions.editCustomer",
						"components.masterActions.createItem",
						"components.masterActions.manageItem",
						"components.masterActions.createSalesPartner",
						"components.masterActions.editSalesPartner",
						"components.agentTabs.commission",
						"components.salesmanProductActions.create",
						"components.salesPersonActions.create",
						"components.salesPersonActions.manage",
						"components.auditTabs.inventory",
						"components.auditTabs.fixedAssets",
						"components.fixedAssets.create",
						"components.fixedAssets.verify",
						"components.auditActions.settings",
					],
					permissions: {
						"YRP Sales Order": { read: true },
						"YRP Delivery Note": { read: true },
						"EYP Return Goods": { read: true, create: true, write: true },
						"Sales Invoice": { read: true },
						"EYP Scheme": { read: true },
						"EYP Cutting Ratio Calculation": { read: true, create: true, write: true },
						"EYP Inventory Audit": { read: true, create: true },
						"EYP Process Audit": { read: true, create: true },
						"EYP Commission Statement": { read: true },
						Customer: { read: true, create: true, write: true },
						Item: { read: true, create: true, write: true },
						"Sales Partner": { read: true, create: true, write: true },
						"Sales Person": { read: true, create: true, write: true },
					},
				}),
			},
		]

		for (const scenario of roleScenarios) {
			resetPartnerBootForTests()
			setActivePinia(createPinia())
			vi.restoreAllMocks()
			vi.spyOn(globalThis, "fetch").mockResolvedValue({
				ok: true,
				status: 200,
				headers: new Headers(),
				json: async () => ({ message: scenario.payload }),
			})
			await ensurePartnerBoot()

			for (const pPath of concretePaths) {
				await partnerRouter.push("/access-denied")
				await partnerRouter.push(pPath)
				const pCurrent = partnerRouter.currentRoute.value

				await webRouter.push("/sales/access-denied")
				await webRouter.push(`/sales${pPath}`)
				const wCurrent = webRouter.currentRoute.value

				const partnerDenied = pCurrent.name === "access-denied"
				const webDenied = wCurrent.name === "sales-access-denied"

				expect(
					webDenied,
					`[${scenario.label}] allow/deny mismatch on ${pPath} (partner=${pCurrent.fullPath}, web=${wCurrent.fullPath})`,
				).toBe(partnerDenied)

				if (!partnerDenied && pPath !== "/access-denied") {
					expect(
						wCurrent.fullPath,
						`[${scenario.label}] final destination mismatch on ${pPath}`,
					).toBe(`/sales${pCurrent.fullPath}`)
				}
			}
		}

		// P3: return_goods/credit_note/:name redirect uses the partner CREDIT_NOTE_ACTION constant ("credit-note")
		await webRouter.push("/sales/return_goods/credit_note/RG-2526-0003")
		expect(webRouter.currentRoute.value.name).toBe("sales-return-goods-detail")
		expect(webRouter.currentRoute.value.query.action).toBe(CREDIT_NOTE_ACTION)
		expect(webRouter.currentRoute.value.query.action).toBe("credit-note")
	})

	it("fails closed (denies access) when a salesPortal route has no matching partner route meta", async () => {
		vi.spyOn(globalThis, "fetch").mockResolvedValue({
			ok: true,
			status: 200,
			headers: new Headers(),
			json: async () => ({ message: makeBootPayload({ roles: ["System Manager"] }) }),
		})

		const unknownRoute = {
			name: "sales-nonexistent-portal-page",
			path: "/sales/nonexistent-portal-page",
			meta: { salesPortal: true },
			matched: [
				{ path: "/sales", meta: { salesPortal: true } },
				{ name: "sales-nonexistent-portal-page", path: "/sales/nonexistent-portal-page", meta: { salesPortal: true } },
			],
		}
		expect(await guardSalesPortalRoute(unknownRoute)).toEqual({ name: "sales-access-denied", replace: true })

		const unknownRedirect = {
			name: "sales-orders",
			path: "/sales/orders",
			meta: { salesPortal: true },
			matched: [
				{ path: "/sales", meta: { salesPortal: true } },
				{ name: "sales-orders", path: "/sales/orders", meta: { salesPortal: true } },
			],
			redirectedFrom: {
				name: "sales-mystery-redirect",
				path: "/sales/mystery-redirect",
				meta: { salesPortal: true },
				matched: [
					{ path: "/sales", meta: { salesPortal: true } },
					{ name: "sales-mystery-redirect", path: "/sales/mystery-redirect", meta: { salesPortal: true } },
				],
			},
		}
		expect(await guardSalesPortalRoute(unknownRedirect)).toEqual({ name: "sales-access-denied", replace: true })
	})

	it("mounts SalesPortalShell child routes once without remounting after guard boot, and retries cleanly after a failed boot", async () => {
		const payload = makeBootPayload()
		const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue({
			ok: true,
			status: 200,
			headers: new Headers(),
			json: async () => ({ message: payload }),
		})

		let mounts = 0
		let unmounts = 0
		const Probe = defineComponent({
			setup() {
				onMounted(() => { mounts += 1 })
				onBeforeUnmount(() => { unmounts += 1 })
				return () => h("div", { "data-single-mount": "ok" }, "ok")
			},
		})

		const router = createRouter({
			history: createMemoryHistory("/web/"),
			routes: [
				{
					path: "/sales",
					component: SalesPortalShell,
					meta: { salesPortal: true },
					children: [{ path: "orders", name: "sales-orders", component: Probe, meta: { salesPortal: true } }],
				},
			],
		})
		router.beforeEach(guardSalesPortalRoute)

		await router.push("/sales/orders")
		await router.isReady()

		const host = document.createElement("div")
		document.body.append(host)
		const app = createApp({ render: () => h(RouterView) })
		app.use(createPinia())
		app.use(PrimeVue)
		app.use(router)
		app.mount(host)

		await nextTick()
		await Promise.resolve()
		await nextTick()

		// Must mount once and never unmount/remount after guard already loaded boot
		expect(mounts).toBe(1)
		expect(unmounts).toBe(0)
		expect(fetchMock.mock.calls.filter(([url]) => String(url).includes("get_boot"))).toHaveLength(1)

		app.unmount()
		host.remove()

		// Retry after a failed boot still works and mounts the child once on success
		resetPartnerBootForTests()
		setActivePinia(createPinia())
		mounts = 0
		unmounts = 0
		fetchMock.mockReset()
		fetchMock.mockRejectedValueOnce(new Error("Boot unavailable"))
		fetchMock.mockRejectedValueOnce(new Error("Boot unavailable"))
		fetchMock.mockResolvedValueOnce({
			ok: true,
			status: 200,
			headers: new Headers(),
			json: async () => ({ message: payload }),
		})

		const retryRouter = createRouter({
			history: createMemoryHistory("/web/"),
			routes: [
				{
					path: "/sales",
					component: SalesPortalShell,
					meta: { salesPortal: true },
					children: [{ path: "orders", name: "sales-orders", component: Probe, meta: { salesPortal: true } }],
				},
			],
		})
		retryRouter.beforeEach(guardSalesPortalRoute)
		await retryRouter.push("/sales/orders")
		await retryRouter.isReady()

		const host2 = document.createElement("div")
		document.body.append(host2)
		const app2 = createApp({ render: () => h(RouterView) })
		app2.use(createPinia())
		app2.use(retryRouter)
		app2.mount(host2)

		await vi.waitFor(() => expect(host2.textContent).toContain("Retry"))
		expect(mounts).toBe(0)

		const retryBtn = [...host2.querySelectorAll("button")].find((b) => b.textContent.trim() === "Retry")
		expect(retryBtn).toBeDefined()
		retryBtn.click()

		await vi.waitFor(() => expect(host2.querySelector('[data-single-mount="ok"]')).not.toBeNull())
		expect(mounts).toBe(1)
		expect(unmounts).toBe(0)

		app2.unmount()
		host2.remove()
	})

	it("prevents unlayered /web global rules in main.css and enterprise.css from overriding portal utilities while preserving keyboard focus", () => {
		const mainCss = readFileSync(resolve(process.cwd(), "src/styles/main.css"), "utf8")
		const enterpriseCss = readFileSync(resolve(process.cwd(), "src/styles/enterprise.css"), "utf8")
		const portalCss = readFileSync(resolve(process.cwd(), "src/departments/sales/portal/styles/web-portal.css"), "utf8")

		// Unlayered element rules in main.css must exclude .sales-portal descendants
		expect(mainCss).not.toMatch(/^button,\s*input,\s*select,\s*textarea\s*\{/m)
		expect(mainCss).toMatch(/:is\(button,\s*input,\s*select,\s*textarea\):where\(:not\(\.sales-portal \*\)\)/)
		expect(mainCss).not.toMatch(/^a\s*\{/m)
		expect(mainCss).toMatch(/^a:where\(:not\(\.sales-portal \*\)\)\s*\{/m)
		expect(mainCss).toMatch(/\.p-select-label\):where\(:not\(\.sales-portal \*\)\)/)

		// Unlayered :focus-visible outline in enterprise.css must exclude .sales-portal so Dialog focus:outline-none wins
		expect(enterpriseCss).not.toMatch(/^:where\(button,\s*a,\s*input,\s*select,\s*textarea,\s*summary,\s*\[tabindex\]\):focus-visible\s*\{/m)
		expect(enterpriseCss).toMatch(/:where\(button,\s*a,\s*input,\s*select,\s*textarea,\s*summary,\s*\[tabindex\]\):where\(:not\(\.sales-portal,\s*\.sales-portal \*\)\):focus-visible/)

		// Portal @layer base supplies margin/padding reset, textarea resize: vertical, and layered :focus-visible fallback
		expect(portalCss).toMatch(/\.sales-portal \*,\s*\.sales-portal \*::before,\s*\.sales-portal \*::after\s*\{[^}]*margin:\s*0;[^}]*padding:\s*0;/s)
		expect(portalCss).toMatch(/\.sales-portal :where\(textarea\)\s*\{[^}]*resize:\s*vertical;/s)
		expect(portalCss).toMatch(/\.sales-portal :where\(button,\s*a,\s*input,\s*select,\s*textarea,\s*summary,\s*\[tabindex\]\):focus-visible\s*\{[^}]*outline:\s*2px solid var\(--accent\);/s)
	})

	it("shows the external /relay link as both launcher card and sidebar item for the same users as /partner", async () => {
		const relayCard = SALES_PORTAL_CARDS.find((card) => card.key === "relay")
		expect(relayCard).toBeDefined()
		expect(relayCard.label).toBe("Relay")
		expect(relayCard.href).toBe("/relay")
		expect(relayCard.external).toBe(true)

		// Hidden when can_open_relay is false (even for System Manager)
		vi.spyOn(globalThis, "fetch").mockResolvedValue({
			ok: true,
			status: 200,
			headers: new Headers(),
			json: async () => ({ message: makeBootPayload({ roles: ["System Manager"], can_open_relay: false }) }),
		})
		const deniedKeys = await getPermittedPortalCardKeys()
		expect(deniedKeys.has("relay")).toBe(false)
		expect(deniedKeys.has("whatsapp_dashboard")).toBe(false)

		// Shown when can_open_relay is true (same boot flag as /partner)
		resetPartnerBootForTests()
		setActivePinia(createPinia())
		vi.restoreAllMocks()
		vi.spyOn(globalThis, "fetch").mockResolvedValue({
			ok: true,
			status: 200,
			headers: new Headers(),
			json: async () => ({ message: makeBootPayload({ roles: ["Relay Communication User"], policy: [], can_open_relay: true }) }),
		})
		const allowedKeys = await getPermittedPortalCardKeys()
		expect(allowedKeys.has("relay")).toBe(true)
		expect(allowedKeys.has("whatsapp_dashboard")).toBe(true)

		// Renders <a href="/relay" target="_blank" rel="noopener"> in both WorkspaceLauncher and CollapsibleNavList
		const router = createRouter({
			history: createMemoryHistory("/web/"),
			routes: [
				{ path: "/sales", name: "sales", component: { render: () => h("div") } },
				{ path: "/sales/whatsapp-dashboard", name: "sales-relay-dashboard", component: { render: () => h("div") } },
			],
		})
		await router.push("/sales")
		await router.isReady()

		const host = document.createElement("div")
		document.body.append(host)
		const app = createApp({
			render: () =>
				h("div", [
					h(WorkspaceLauncher, { title: "Sales", items: [relayCard] }),
					h(CollapsibleNavList, { items: [relayCard], label: "Sales workspaces", pinned: true }),
				]),
		})
		app.use(PrimeVue)
		app.use(router)
		app.mount(host)
		await nextTick()

		const launcherLink = host.querySelector("a.workspace-launcher__card")
		expect(launcherLink).not.toBeNull()
		expect(launcherLink.getAttribute("href")).toBe("/relay")
		expect(launcherLink.getAttribute("target")).toBe("_blank")
		expect(launcherLink.getAttribute("rel")).toContain("noopener")

		const sidebarLink = host.querySelector("a.collapsible-nav__item")
		expect(sidebarLink).not.toBeNull()
		expect(sidebarLink.getAttribute("href")).toBe("/relay")
		expect(sidebarLink.getAttribute("target")).toBe("_blank")
		expect(sidebarLink.getAttribute("rel")).toContain("noopener")

		app.unmount()
		host.remove()
	})

	it("keeps portalCards.js lightweight (no @/router/routes, no layout/page/workspace configs) and matches partner navigation permissions", async () => {
		const cardsSource = readFileSync(resolve(process.cwd(), "src/departments/sales/portalCards.js"), "utf8")
		expect(cardsSource).not.toContain("@/router/routes")
		expect(cardsSource).not.toContain("@/config/navigation")
		expect(cardsSource).not.toContain("@/config/workspaces")
		expect(cardsSource).not.toContain("@/config/lists")
		expect(cardsSource).not.toContain("@/config/reports")
		expect(cardsSource).not.toContain("AppShell")
		expect(cardsSource).not.toContain("AppSidebar")
		expect(cardsSource).not.toContain("BottomNav")

		const { navigation } = await import("@/config/navigation")
		const { canAccessItem } = await import("@/permissions")

		const scenarios = [
			makeBootPayload({ roles: ["Sales User"] }),
			makeBootPayload({
				roles: ["Fabric User"],
				policy: ["pages.fabricBills"],
				permissions: { "SD YRP Fabric Bill": { read: true } },
			}),
			makeBootPayload({
				roles: ["Relay Communication User"],
				policy: [],
				permissions: {},
				can_open_relay: true,
			}),
		]

		for (const payload of scenarios) {
			resetPartnerBootForTests()
			setActivePinia(createPinia())
			vi.restoreAllMocks()
			vi.spyOn(globalThis, "fetch").mockResolvedValue({
				ok: true,
				status: 200,
				headers: new Headers(),
				json: async () => ({ message: payload }),
			})
			const lightKeys = await getLightPortalCardKeys()
			const guardKeys = await getPermittedPortalCardKeys()
			expect([...lightKeys].sort()).toEqual([...guardKeys].sort())

			const expectedNav = navigation.filter(canAccessItem).map((entry) => entry.name)
			const actualNav = getPermittedPortalNavItems().map((entry) => entry.name)
			expect(actualNav).toEqual(expectedNav)
		}
	})

	it("keeps portalGuard.js free of @/router/routes, AppShell/AppSidebar/BottomNav and barrel configs, and stays strictly synced with partner definitions", async () => {
		const guardSource = readFileSync(resolve(process.cwd(), "src/departments/sales/portalGuard.js"), "utf8")
		expect(guardSource).not.toContain("@/router/routes")
		expect(guardSource).not.toContain("@/config/navigation")
		expect(guardSource).not.toMatch(/from\s+["']@\/config\/workspaces["']/)
		expect(guardSource).not.toMatch(/from\s+["']@\/config\/lists["']/)
		expect(guardSource).not.toMatch(/from\s+["']@\/config\/reports["']/)
		expect(guardSource).not.toContain("AppShell")
		expect(guardSource).not.toContain("AppSidebar")
		expect(guardSource).not.toContain("BottomNav")

		// Verify extracted PORTAL_ROUTE_ACCESS matches every partner route name, workspaceKey, listKey, bare, public
		const partnerByName = flattenNames(partnerRoutes)
		for (const [name, route] of partnerByName.entries()) {
			const extracted = PORTAL_ROUTE_ACCESS.byName[name]
			expect(extracted, `missing extracted route meta for ${name}`).toBeDefined()
			expect(Boolean(extracted.bare)).toBe(Boolean(route.meta?.bare))
			expect(Boolean(extracted.public)).toBe(Boolean(route.meta?.public))
			expect(extracted.workspaceKey ?? null).toBe(route.meta?.workspace?.key ?? null)
			expect(extracted.listKey ?? null).toBe(route.meta?.list?.key ?? null)
			expect(extracted.access !== undefined).toBe(route.meta?.access !== undefined)
		}

		// Verify extracted PORTAL_NAV_ACCESS matches navigation order and labels
		const { navigation } = await import("@/config/navigation")
		expect(PORTAL_NAV_ACCESS.map((item) => item.name)).toEqual(navigation.map((item) => item.name))
		expect(PORTAL_NAV_ACCESS.map((item) => item.label)).toEqual(navigation.map((item) => item.label))
	})

	it("consumes embedded window.partnerBoot with zero fetch calls and keeps JS target es2015 with modern cssTarget", async () => {
		const payload = makeBootPayload({ csrf_token: "embedded-csrf-456" })
		window.partnerBoot = payload
		const fetchSpy = vi.spyOn(globalThis, "fetch")
		try {
			const boot = await ensurePartnerBoot()
			expect(fetchSpy).not.toHaveBeenCalled()
			expect(boot.user).toBe(payload.user)
			expect(boot.csrfToken).toBe("embedded-csrf-456")
			expect(boot.policy).toEqual(payload.policy)
			expect(useSessionStore().isLoggedIn).toBe(true)
		} finally {
			delete window.partnerBoot
		}

		const viteConfig = readFileSync(resolve(process.cwd(), "vite.config.js"), "utf8")
		expect(viteConfig).toContain('target: "es2015"')
		expect(viteConfig).toMatch(/cssTarget:\s*\[[^\]]*chrome111/)
	})

	it("renders /partner bottom navigation below 768px with matching items, permissions, /web/sales links and clearance", async () => {
		const payload = makeBootPayload({
			roles: ["System Manager"],
			policy: [
				"pages.orders",
				"navigation.orders",
				"components.orderTabs.operations",
				"pages.orderProcess",
				"pages.packingSlips",
				"pages.stock",
				"components.stockTabs.ppoReport",
				"pages.scheme",
				"pages.accounts",
				"components.accountTabs.standard",
			],
			permissions: {
				"YRP Sales Order": { read: true },
				"YRP Delivery Note": { read: true },
				"YRP Production Order": { report: true },
				"Sales Invoice": { read: true },
			},
			reports: ["ppo", "scheme-customer-wise", "party-wise-total-sales"],
			can_open_relay: true,
		})
		useBootStore().apply(payload)

		window.matchMedia = vi.fn((query) => ({
			matches: query.includes("max-width: 767px"),
			media: query,
			addEventListener() {},
			removeEventListener() {},
		}))

		const router = createRouter({
			history: createMemoryHistory("/web/"),
			routes: [
				{ path: "/sales", name: "sales", component: { render: () => h("div") } },
				...SALES_PORTAL_ROUTES.map((r) => ({
					...r,
					component: { render: () => h("div") },
					children: r.children.map((c) => ({ ...c, component: { render: () => h("div") } })),
				})),
			],
		})
		await router.push("/sales/orders")
		await router.isReady()

		const host = document.createElement("div")
		document.body.append(host)
		const app = createApp({
			setup() {
				const hostRouter = useRouter()
				const proxy = createPortalRouterProxy(hostRouter)
				return () => h(defineComponent({
					setup() {
						// Provide portal router proxy just like SalesPortalShell does
						return () => h(SalesBottomNav)
					},
				}))
			},
		})
		app.use(createPinia())
		app.use(router)
		useBootStore().apply(payload)
		app.provide(
			(await import("vue-router")).routerKey,
			createPortalRouterProxy(router),
		)
		app.mount(host)
		await nextTick()

		const nav = host.querySelector('nav[aria-label="Main"]')
		expect(nav).not.toBeNull()
		const tabLinks = [...nav.querySelectorAll("a")]
		expect(tabLinks.map((a) => a.textContent.trim())).toEqual(["Orders", "Process Order", "Packing Slips", "Stock"])
		expect(tabLinks.map((a) => a.getAttribute("href"))).toEqual([
			"/web/sales/orders",
			"/web/sales/order-process",
			"/web/sales/packing-slips",
			"/web/sales/stock",
		])
		expect(tabLinks[0].getAttribute("aria-current")).toBe("page")

		const moreBtn = nav.querySelector("button")
		expect(moreBtn).not.toBeNull()
		expect(moreBtn.textContent.trim()).toBe("More")

		const css = readFileSync(resolve(process.cwd(), "src/departments/sales/portal/styles/web-portal.css"), "utf8")
		expect(css).toMatch(/sales-portal-shell--has-bottom-nav\s+\.sales-portal-frame\s*\{[^}]*padding-bottom:\s*var\(--spacing-nav\)/)

		app.unmount()
		host.remove()
	})

	it("tightens desktop vertical chrome strictly inside .sales-portal to reclaim >=56px for table rows", () => {
		const css = readFileSync(resolve(process.cwd(), "src/departments/sales/portal/styles/web-portal.css"), "utf8")
		const desktopBlock = css.slice(css.indexOf("@media (min-width: 768px)"))
		expect(desktopBlock).toContain(".sales-portal .sales-portal-frame")
		expect(desktopBlock).toContain(".sales-portal [data-workspace] > header")
		expect(desktopBlock).toContain(".sales-portal [data-workspace-content]")
		expect(desktopBlock).toContain(".sales-portal [data-workspace-content] header:empty")
		expect(desktopBlock).toContain(".sales-portal [data-list-card] > div:first-child")
		expect(desktopBlock).toContain(".sales-portal [data-workspace] [data-report]")
		expect(desktopBlock).toContain(".sales-portal [data-stock-report]")
		// Every rule in the desktop compensation block must be scoped under .sales-portal
		for (const line of desktopBlock.split("\n")) {
			const trimmed = line.trim()
			if (trimmed.endsWith("{") && !trimmed.startsWith("@media")) {
				expect(trimmed).toContain(".sales-portal")
			}
		}
	})

	it("meets >=4.5:1 WCAG AA for light-mode Sales accent and matches or exceeds /partner dark-mode muted contrast", () => {
		const enterpriseCss = readFileSync(resolve(process.cwd(), "src/styles/enterprise.css"), "utf8")
		const portalCss = readFileSync(resolve(process.cwd(), "src/departments/sales/portal/styles/web-portal.css"), "utf8")

		const hexToRgb = (hex) => {
			const h = hex.replace("#", "")
			return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)]
		}
		const relLum = ([r, g, b]) => {
			const f = (v) => {
				const s = v / 255
				return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
			}
			return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b)
		}
		const contrast = (a, b) => {
			const l1 = relLum(hexToRgb(a))
			const l2 = relLum(hexToRgb(b))
			return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)
		}

		const lightAccentHex = enterpriseCss.match(/--erp-accent-700:\s*(#[0-9A-Fa-f]{6})/)?.[1]
		const lightSurfaceHex = enterpriseCss.match(/--erp-surface:\s*(#[0-9A-Fa-f]{6})/)?.[1]
		const lightSoftHex = enterpriseCss.match(/--erp-accent-50:\s*(#[0-9A-Fa-f]{6})/)?.[1]
		const darkSurfaceHex = enterpriseCss.match(/:root\.erp-dark\s*\{[\s\S]*?--erp-surface:\s*(#[0-9A-Fa-f]{6})/)?.[1]
		const darkMutedHex = portalCss.match(/:root\.erp-dark \.sales-portal\s*\{[\s\S]*?--ink-gray-5:\s*(#[0-9A-Fa-f]{6})/)?.[1]

		expect(lightAccentHex).toBeTruthy()
		expect(darkMutedHex).toBeTruthy()
		// Light mode accent on white surface / white button text and on accent-soft chip
		expect(contrast(lightAccentHex, lightSurfaceHex)).toBeGreaterThanOrEqual(4.5)
		expect(contrast(lightAccentHex, lightSoftHex)).toBeGreaterThanOrEqual(4.5)
		// Dark mode muted text at least as strong as /partner (#b9c3cf on #14171a = 10.08)
		expect(contrast(darkMutedHex, darkSurfaceHex)).toBeGreaterThanOrEqual(contrast("#b9c3cf", "#14171a"))
	})

	it("toggles Compact and Comfortable density reactively across SalesPortalShell and popup container", async () => {
		localStorage.removeItem(SALES_DENSITY_STORAGE_KEY)
		setSalesPortalDensity("compact")

		const payload = makeBootPayload()
		vi.spyOn(globalThis, "fetch").mockResolvedValue({
			ok: true,
			status: 200,
			headers: new Headers(),
			json: async () => ({ message: payload }),
		})
		await ensurePartnerBoot()

		const router = createRouter({
			history: createMemoryHistory("/web/"),
			routes: [
				{
					path: "/sales",
					component: SalesPortalShell,
					meta: { salesPortal: true },
					children: [{ path: "orders", name: "sales-orders", component: { render: () => h("div", "orders") }, meta: { salesPortal: true } }],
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
		await nextTick()

		const shell = host.querySelector("[data-shell]")
		const popups = document.getElementById(PORTAL_CONTAINER_ID)
		expect(shell.getAttribute("data-density")).toBe("compact")
		expect(popups.getAttribute("data-density")).toBe("compact")

		setSalesPortalDensity("comfortable")
		await nextTick()
		expect(salesPortalDensity.value).toBe("comfortable")
		expect(localStorage.getItem(SALES_DENSITY_STORAGE_KEY)).toBe("comfortable")
		expect(shell.getAttribute("data-density")).toBe("comfortable")
		expect(popups.getAttribute("data-density")).toBe("comfortable")

		setSalesPortalDensity("compact")
		await nextTick()
		expect(localStorage.getItem(SALES_DENSITY_STORAGE_KEY)).toBe("compact")
		expect(shell.getAttribute("data-density")).toBe("compact")

		app.unmount()
		host.remove()
	})

	it("coalesces Sales portal chunks in Vite config without touching non-Sales chunks and keeps off-screen widgets lazy", () => {
		const viteConfig = readFileSync(resolve(process.cwd(), "vite.config.js"), "utf8")
		expect(viteConfig).toContain("manifest: true")
		expect(viteConfig).toContain("includeDependenciesRecursively: false")
		expect(viteConfig).toContain("sales-portal-boot")
		expect(viteConfig).toContain("sales-portal-core")

		const workspacePage = readFileSync(resolve(process.cwd(), "src/departments/sales/portal/pages/WorkspacePage.vue"), "utf8")
		expect(workspacePage).not.toMatch(/^import ReportView from /m)
		expect(workspacePage).toContain('import("@/components/report/ReportView.vue")')

		const listView = readFileSync(resolve(process.cwd(), "src/departments/sales/portal/components/list/ListView.vue"), "utf8")
		expect(listView).not.toMatch(/^import ListCards from /m)
		expect(listView).not.toMatch(/^import BackgroundListExport from /m)
		expect(listView).not.toMatch(/^import \{ downloadTable \} from /m)
		expect(listView).toContain('import("@/utils/export")')

		const listFilters = readFileSync(resolve(process.cwd(), "src/departments/sales/portal/components/list/ListFilters.vue"), "utf8")
		expect(listFilters).toContain('v-if="isDialogOpen"')

		const filterControl = readFileSync(resolve(process.cwd(), "src/departments/sales/portal/components/list/FilterControl.vue"), "utf8")
		expect(filterControl).not.toMatch(/^import LinkInput from /m)
		expect(filterControl).not.toMatch(/^import MultiLinkInput from /m)

		const shell = readFileSync(resolve(process.cwd(), "src/departments/sales/SalesPortalShell.vue"), "utf8")
		expect(shell).not.toMatch(/^import NewsLetterDialog from /m)
		expect(shell).toContain("boot.hasNewsLetters")
	})

	it("prefetches the active list and preloadCount during guardSalesPortalRoute only when permitted, and consumes it once", async () => {
		const { clearListPrefetch, takeListPrefetch, takeCountPrefetch } = await import("./portalListPrefetch.js")
		const { createServerListResource } = await import("@/components/list/server-resource")
		const { parseListQuery, getServerArgs } = await import("@/components/list/query")
		clearListPrefetch()

		const rows = [{ name: "ORD-0001", customer: "Malabar" }]
		const fetchSpy = vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
			const str = String(url)
			if (str.includes("get_all_orders")) {
				return { ok: true, status: 200, headers: new Headers(), json: async () => ({ message: rows }) }
			}
			if (str.includes("get_pending_orders_count")) {
				return { ok: true, status: 200, headers: new Headers(), json: async () => ({ message: 7 }) }
			}
			throw new Error(`Unexpected fetch: ${str}`)
		})

		// 1. Denied user (fail closed): zero list or count fetches!
		window.partnerBoot = makeBootPayload({ policy: [], permissions: {}, is_internal: true })
		const deniedLocation = {
			name: "sales-orders",
			path: "/sales/orders",
			query: { tab: "all" },
			meta: { salesPortal: true },
			matched: [
				{ path: "/sales", meta: { salesPortal: true } },
				{ name: "sales-orders", path: "/sales/orders", meta: { salesPortal: true } },
			],
		}
		const deniedResult = await guardSalesPortalRoute(deniedLocation)
		expect(deniedResult).toEqual({ name: "sales-access-denied", replace: true })
		expect(fetchSpy).not.toHaveBeenCalled()

		// 2. Permitted user: prefetches get_all_orders + get_pending_orders_count in parallel with mount
		resetPartnerBootForTests()
		window.partnerBoot = makeBootPayload({
			is_internal: true,
			policy: ["pages.orders", "navigation.orders", "components.orderTabs.operations"],
			permissions: { "YRP Sales Order": { read: true } },
		})
		const allowedLocation = {
			name: "sales-orders",
			path: "/sales/orders",
			query: { tab: "all" },
			meta: { salesPortal: true },
			matched: [
				{ path: "/sales", meta: { salesPortal: true } },
				{ name: "sales-orders", path: "/sales/orders", meta: { salesPortal: true } },
			],
		}
		const allowedResult = await guardSalesPortalRoute(allowedLocation)
		expect(allowedResult).toBe(true)

		const urls = fetchSpy.mock.calls.map(([u]) => String(u))
		expect(urls.some((u) => u.includes("get_all_orders"))).toBe(true)
		expect(urls.some((u) => u.includes("get_pending_orders_count"))).toBe(true)

		// Consuming the count prefetch succeeds once and is empty on second take
		const prefetchedCount = takeCountPrefetch("orders", "pending")
		expect(prefetchedCount).not.toBeNull()
		expect(await prefetchedCount).toBe(7)
		expect(takeCountPrefetch("orders", "pending")).toBeNull()

		// createServerListResource consumes the list prefetch once without firing a second get_all_orders call
		const listConfig = allowedLocation.meta.workspace.tabs.find((t) => t.key === "all").list
		const parsed = parseListQuery(listConfig, { tab: "all" }, { tabKey: "tab", fixedTab: "all" })
		const beforeCount = fetchSpy.mock.calls.filter(([u]) => String(u).includes("get_all_orders")).length
		const resource = createServerListResource(listConfig)
		await resource.load(parsed, { page: 1 })
		expect(resource.state.rows).toEqual(rows)
		expect(fetchSpy.mock.calls.filter(([u]) => String(u).includes("get_all_orders")).length).toBe(beforeCount)

		// Reload (recount: true) fetches fresh from the server
		const args = getServerArgs(listConfig, parsed, { page: 1, search: "" })
		expect(takeListPrefetch("orders", "all", args)).toBeNull()
		await resource.load(parsed, { page: 1, recount: true })
		expect(fetchSpy.mock.calls.filter(([u]) => String(u).includes("get_all_orders")).length).toBe(beforeCount + 1)

		delete window.partnerBoot
		clearListPrefetch()
	})

	it("salesEarlyPrefetch fails closed when boot/permissions/layout lock deny access, and prefetches exact list APIs when permitted", async () => {
		const { runEarlySalesPrefetch } = await import("./salesEarlyPrefetch.js")
		const { clearListPrefetch, takeCountPrefetch, takeListPrefetch } = await import("./portalListPrefetch.js")
		clearListPrefetch()

		const makeWin = ({ pathname = "/web/sales/orders", search = "?tab=all", webBoot = { partner_installed: true }, partnerBoot = null } = {}) => ({
			location: { pathname, search },
			csrf_token: "tok-123",
			frappe: { boot: webBoot },
			partnerBoot,
		})

		const fetchFn = vi.fn(async (url) => ({
			ok: true,
			status: 200,
			json: async () => ({ message: String(url).includes("_count") ? 5 : [{ name: "ORD-1" }] }),
		}))

		// 1. Missing embedded partnerBoot -> fail closed, 0 fetches
		expect(runEarlySalesPrefetch({ win: makeWin({ partnerBoot: null }), fetchFn })).toBe(false)
		expect(fetchFn).not.toHaveBeenCalled()

		// 2. Denied user (missing policy/perm) -> fail closed, 0 fetches
		expect(runEarlySalesPrefetch({ win: makeWin({ partnerBoot: makeBootPayload({ policy: [], permissions: {} }) }), fetchFn })).toBe(false)
		expect(fetchFn).not.toHaveBeenCalled()

		// 3. User locked to another department -> fail closed, 0 fetches
		const permittedBoot = makeBootPayload({
			is_internal: true,
			policy: ["pages.orders", "navigation.orders", "components.orderTabs.operations"],
			permissions: { "YRP Sales Order": { read: true } },
		})
		const lockedOtherDept = {
			partner_installed: true,
			ui_config: { meta: { render_mode: "Registered Experience", experience_key: "cutting", department_layout: "Cutting" } },
		}
		expect(runEarlySalesPrefetch({ win: makeWin({ webBoot: lockedOtherDept, partnerBoot: permittedBoot }), fetchFn })).toBe(false)
		expect(fetchFn).not.toHaveBeenCalled()

		// 4. Filtered URL -> skips early prefetch so parseListQuery handles complex filters
		expect(runEarlySalesPrefetch({ win: makeWin({ search: "?tab=all&customer=Malabar", partnerBoot: permittedBoot }), fetchFn })).toBe(false)
		expect(fetchFn).not.toHaveBeenCalled()

		// 5. Permitted clean URL -> fires exact get_all_orders + get_pending_orders_count and hands off via window slot
		const win = makeWin({ partnerBoot: permittedBoot })
		expect(runEarlySalesPrefetch({ win, fetchFn })).toBe(true)
		const calledUrls = fetchFn.mock.calls.map(([u]) => String(u))
		expect(calledUrls.some((u) => u.includes("essdee_yrp_partner.api.orders.get_all_orders") && u.includes("page_length=200"))).toBe(true)
		expect(calledUrls.some((u) => u.includes("essdee_yrp_partner.api.orders.get_pending_orders_count"))).toBe(true)

		// Handoff into portalListPrefetch works once and clears
		window.__salesPortalEarlyPrefetch = win.__salesPortalEarlyPrefetch
		const args = { filters: [], order_by: "modified desc", start: 0, page_length: 200 }
		const rowsPromise = takeListPrefetch("orders", "all", args)
		expect(rowsPromise).not.toBeNull()
		expect(await rowsPromise).toEqual([{ name: "ORD-1" }])
		expect(takeListPrefetch("orders", "all", args)).toBeNull()
		const countPromise = takeCountPrefetch("orders", "pending")
		expect(await countPromise).toBe(5)

		// 6. Non-OK HTTP response resolves to null so createServerListResource falls back to normal tab.api
		const errWin = makeWin({ pathname: "/web/sales/packing-slips", search: "?tab=all", partnerBoot: makeBootPayload({ policy: ["pages.packingSlips"], permissions: { "YRP Delivery Note": { read: true } } }) })
		const failFetch = vi.fn(async () => ({ ok: false, status: 500, json: async () => ({}) }))
		expect(runEarlySalesPrefetch({ win: errWin, fetchFn: failFetch })).toBe(true)
		window.__salesPortalEarlyPrefetch = errWin.__salesPortalEarlyPrefetch
		const psArgs = { filters: [], order_by: "creation desc", start: 0, page_length: 200 }
		expect(await takeListPrefetch("packing-slips", "all", psArgs)).toBeNull()

		delete window.__salesPortalEarlyPrefetch
		clearListPrefetch()
	})

	it("keeps portalBoot.js free of portal session/API/UI imports and marks WorkspacePage ready immediately on non-list tabs", () => {
		const bootSrc = readFileSync(resolve(process.cwd(), "src/departments/sales/portalBoot.js"), "utf8")
		expect(bootSrc).not.toMatch(/stores\/session/)
		expect(bootSrc).not.toMatch(/auth\/session-manager/)
		expect(bootSrc).not.toMatch(/SalesPortalShell/)

		const wsSrc = readFileSync(resolve(process.cwd(), "src/departments/sales/portal/pages/WorkspacePage.vue"), "utf8")
		expect(wsSrc).toContain("markSalesPortalReady")
		expect(wsSrc).toMatch(/type !== "list"/)

		const viteSrc = readFileSync(resolve(process.cwd(), "vite.config.js"), "utf8")
		expect(viteSrc).not.toContain("portalListPrefetch")
	})

	it("never prefetches on document open, back, panel open, or same-workspace tab switch/return, and drops unconsumed prefetches on workspace switch and navigation cancel", async () => {
		resetPartnerBootForTests()
		resetPrefetchStateForTests()
		const payload = makeBootPayload({
			policy: [
				"pages.orders",
				"navigation.orders",
				"components.orderTabs.operations",
				"routePolicies.orderDetail",
				"pages.packingSlips",
			],
		})
		window.partnerBoot = payload

		const fetchUrls = []
		vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
			fetchUrls.push(String(url))
			return {
				ok: true,
				status: 200,
				headers: new Headers(),
				json: async () => ({ message: String(url).includes("_count") ? 3 : [{ name: "ORD-1" }] }),
			}
		})

		const makeOrdersRoot = (tab = "all", extraQuery = {}) => ({
			name: "sales-orders",
			path: "/sales/orders",
			fullPath: `/sales/orders?tab=${tab}`,
			query: { tab, ...extraQuery },
			meta: { salesPortal: true },
			matched: [
				{ path: "/sales", meta: { salesPortal: true } },
				{ name: "sales-orders", path: "/sales/orders", meta: { salesPortal: true } },
			],
		})
		const makeOrdersDetail = (name = "ORD-000006", tab = "all") => ({
			name: "sales-orders-detail",
			path: `/sales/orders/${name}`,
			fullPath: `/sales/orders/${name}?tab=${tab}`,
			params: { name },
			query: { tab },
			meta: { salesPortal: true },
			matched: [
				{ path: "/sales", meta: { salesPortal: true } },
				{ name: "sales-orders", path: "/sales/orders", meta: { salesPortal: true } },
				{ name: "sales-orders-detail", path: "/sales/orders/:name", meta: { salesPortal: true } },
			],
		})
		const makePackingSlipsRoot = (tab = "all") => ({
			name: "sales-packing-slips",
			path: "/sales/packing-slips",
			fullPath: `/sales/packing-slips?tab=${tab}`,
			query: { tab },
			meta: { salesPortal: true },
			matched: [
				{ path: "/sales", meta: { salesPortal: true } },
				{ name: "sales-packing-slips", path: "/sales/packing-slips", meta: { salesPortal: true } },
			],
		})
		const makePackingSlipsDetail = (name = "SD-2627-00004", tab = "all") => ({
			name: "sales-packing-slips-detail",
			path: `/sales/packing-slips/${name}`,
			fullPath: `/sales/packing-slips/${name}?tab=${tab}`,
			params: { name },
			query: { tab },
			meta: { salesPortal: true },
			matched: [
				{ path: "/sales", meta: { salesPortal: true } },
				{ name: "sales-packing-slips", path: "/sales/packing-slips", meta: { salesPortal: true } },
				{ name: "sales-packing-slips-detail", path: "/sales/packing-slips/:name", meta: { salesPortal: true } },
			],
		})

		try {
			// 1. Initial load of /sales/orders?tab=all prefetches list + pending count
			const nav1 = beginPrefetchNavigation({ isInitial: true })
			const initialOrders = makeOrdersRoot("all")
			expect(await guardSalesPortalRoute(initialOrders, null, nav1)).toBe(true)
			expect(fetchUrls.some((u) => u.includes("get_all_orders"))).toBe(true)
			expect(fetchUrls.some((u) => u.includes("get_pending_orders_count"))).toBe(true)
			expect(window.__salesPortalEarlyPrefetch.list.size).toBe(1)
			expect(window.__salesPortalEarlyPrefetch.count.size).toBe(1)
			finishPrefetchNavigation(nav1, { cancelled: false })
			await new Promise((r) => setTimeout(r, 10))
			// Unconsumed prefetches do not outlive their navigation
			expect(window.__salesPortalEarlyPrefetch.list.size).toBe(0)
			expect(window.__salesPortalEarlyPrefetch.count.size).toBe(0)

			// 2. Open a row (/sales/orders?tab=all -> /sales/orders/ORD-000006?tab=all): NO list/count request, store empty
			fetchUrls.length = 0
			const nav2 = beginPrefetchNavigation({ isInitial: false })
			const detailLoc = makeOrdersDetail("ORD-000006", "all")
			expect(await guardSalesPortalRoute(detailLoc, initialOrders, nav2)).toBe(true)
			expect(fetchUrls).toEqual([])
			expect(window.__salesPortalEarlyPrefetch.list.size).toBe(0)
			expect(window.__salesPortalEarlyPrefetch.count.size).toBe(0)

			// 3. Back (/sales/orders/ORD-000006?tab=all -> /sales/orders?tab=all): same workspace mounted -> NO prefetch
			const nav3 = beginPrefetchNavigation({ isInitial: false })
			const backOrders = makeOrdersRoot("all")
			expect(await guardSalesPortalRoute(backOrders, detailLoc, nav3)).toBe(true)
			expect(fetchUrls).toEqual([])
			expect(window.__salesPortalEarlyPrefetch.list.size).toBe(0)
			expect(window.__salesPortalEarlyPrefetch.count.size).toBe(0)

			// 4. Tab switch and return (All -> Draft -> All): same workspace -> NO guard prefetch, fresh API on every load
			const nav4 = beginPrefetchNavigation({ isInitial: false })
			const draftOrders = makeOrdersRoot("draft")
			expect(await guardSalesPortalRoute(draftOrders, backOrders, nav4)).toBe(true)
			const nav5 = beginPrefetchNavigation({ isInitial: false })
			const returnAll = makeOrdersRoot("all")
			expect(await guardSalesPortalRoute(returnAll, draftOrders, nav5)).toBe(true)
			expect(fetchUrls).toEqual([])
			expect(window.__salesPortalEarlyPrefetch.list.size).toBe(0)

			// 5. Panel open over workspace (?panel=invoice) or direct detail URL: NO list or count prefetch
			const navPanel = beginPrefetchNavigation({ isInitial: true })
			expect(await guardSalesPortalRoute(makeOrdersRoot("all", { panel: "invoice" }), null, navPanel)).toBe(true)
			expect(fetchUrls).toEqual([])
			const navDirectDetail = beginPrefetchNavigation({ isInitial: true })
			expect(await guardSalesPortalRoute(makePackingSlipsDetail("SD-2627-00004", "all"), null, navDirectDetail)).toBe(true)
			expect(fetchUrls).toEqual([])

			// 6. Workspace to workspace (/sales/orders -> /sales/packing-slips): drops prior unconsumed, prefetches new workspace
			seedListPrefetch("orders", "all", { filters: [], order_by: "modified desc", start: 0, page_length: 200 }, Promise.resolve([{ name: "STALE" }]))
			seedCountPrefetch("orders", "pending", Promise.resolve(99))
			const navWs = beginPrefetchNavigation({ isInitial: false })
			expect(hasListPrefetch("orders", "all", { filters: [], order_by: "modified desc", start: 0, page_length: 200 })).toBe(false)
			expect(hasCountPrefetch("orders", "pending")).toBe(false)
			expect(await guardSalesPortalRoute(makePackingSlipsRoot("all"), returnAll, navWs)).toBe(true)
			expect(fetchUrls.some((u) => u.includes("get_all_packing_slips"))).toBe(true)
			expect(window.__salesPortalEarlyPrefetch.list.size).toBe(1)

			// 7. Late navigation cancel: cancelled navigation clears immediately, and superseded guard does not seed
			finishPrefetchNavigation(navWs, { cancelled: true })
			expect(window.__salesPortalEarlyPrefetch.list.size).toBe(0)
			expect(window.__salesPortalEarlyPrefetch.count.size).toBe(0)

			fetchUrls.length = 0
			const staleNav = beginPrefetchNavigation({ isInitial: false })
			// Supersede staleNav before guard finishes
			beginPrefetchNavigation({ isInitial: false })
			expect(await guardSalesPortalRoute(makePackingSlipsRoot("all"), returnAll, staleNav)).toBe(true)
			expect(fetchUrls).toEqual([])
			expect(window.__salesPortalEarlyPrefetch.list.size).toBe(0)
		} finally {
			delete window.partnerBoot
			resetPrefetchStateForTests()
		}
	})

	it("never serves a pre-write list or count response after a non-GET portal call or realtime refresh, even when already in flight", async () => {
		resetPartnerBootForTests()
		resetPrefetchStateForTests()
		window.partnerBoot = makeBootPayload()
		await ensurePartnerBoot()

		const { call } = await import("@/api/client")
		const { createServerListResource } = await import("@/components/list/server-resource")

		const args = { filters: [], order_by: "modified desc", start: 0, page_length: 200 }
		let resolveOldRows
		let resolveOldCount
		const oldRowsPromise = new Promise((r) => { resolveOldRows = r })
		const oldCountPromise = new Promise((r) => { resolveOldCount = r })

		seedListPrefetch("orders", "all", args, oldRowsPromise)
		seedCountPrefetch("orders", "pending", oldCountPromise)

		// Take both prefetches BEFORE the write completes (simulates in-flight consumption!)
		const takenRows = takeListPrefetch("orders", "all", args)
		const takenCount = takeCountPrefetch("orders", "pending")
		expect(takenRows).not.toBeNull()
		expect(takenCount).not.toBeNull()

		// Also seed a second unconsumed pair to verify pending entries are dropped by POST
		seedListPrefetch("orders", "all", args, Promise.resolve([{ name: "STALE-PENDING" }]))
		seedCountPrefetch("orders", "pending", Promise.resolve(42))

		// Execute a non-GET (POST) portal API call
		vi.spyOn(globalThis, "fetch").mockResolvedValueOnce({
			ok: true,
			status: 200,
			headers: new Headers(),
			json: async () => ({ message: { ok: true } }),
		})
		await call("essdee_yrp_partner.api.orders.submit_order", { name: "ORD-1" })

		// Pending prefetches were cleared immediately
		expect(hasListPrefetch("orders", "all", args)).toBe(false)
		expect(hasCountPrefetch("orders", "pending")).toBe(false)

		// Even when the pre-write in-flight promises resolve AFTER the write, they MUST resolve to null
		resolveOldRows([{ name: "ORD-1", status: "Draft" }])
		resolveOldCount(7)
		expect(await takenRows).toBeNull()
		expect(await takenCount).toBeNull()

		// createServerListResource falls through to a fresh tab.api call when an in-flight prefetch is invalidated mid-flight
		let resolvePrefetch2
		const prefetch2 = new Promise((r) => { resolvePrefetch2 = r })
		seedListPrefetch("orders", "all", args, prefetch2)
		const freshApi = vi.fn(async () => [{ name: "ORD-1", status: "Submitted" }])
		const resource = createServerListResource({
			key: "orders",
			pageLength: 200,
			defaultSort: "modified desc",
			filters: [],
			tabs: [{ key: "all", api: freshApi, count: vi.fn(async () => 1) }],
		})
		const loadPromise = resource.load({ tab: "all", filters: {}, sort: { field: "modified", order: "desc" }, pageLength: 200 })
		// Simulate realtime refresh invalidating prefetches before the pre-write prefetch settles
		invalidatePrefetches()
		resolvePrefetch2([{ name: "ORD-1", status: "Draft" }])
		await loadPromise
		expect(freshApi).toHaveBeenCalledTimes(1)
		expect(resource.state.rows).toEqual([{ name: "ORD-1", status: "Submitted" }])

		delete window.partnerBoot
		resetPrefetchStateForTests()
	})
})
