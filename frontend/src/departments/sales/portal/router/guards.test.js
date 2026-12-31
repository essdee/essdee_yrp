import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { createMemoryHistory, createRouter } from "vue-router"
import { getLandingRoute, installGuards } from "./guards.js"
import { routes } from "./routes.js"
import { useBootStore } from "@/stores/boot"

vi.mock("@/layouts/AppShell.vue", () => ({ default: { template: "<div />" } }))

const Blank = { template: "<div />" }
const user = "partner@example.invalid"

function makeRouter() {
	const [login, shell] = routes
	const router = createRouter({
		history: createMemoryHistory(),
		routes: [
			login,
			{
				...shell,
				children: [
					{
						path: "reports",
						name: "reports",
						component: Blank,
						meta: { access: () => false },
					},
					{ path: "reports/:name", name: "report", component: Blank, meta: { access: () => false } },
					...shell.children,
				],
			},
		],
	})
	installGuards(router)
	return router
}

describe("route guard", () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		useBootStore().user = user
		vi.stubGlobal("fetch", vi.fn())
	})

	it("sends a guest to login with the page as redirect, without asking the server", async () => {
		useBootStore().user = "Guest"
		const router = makeRouter()
		await router.push("/orders?tab=draft")
		expect(router.currentRoute.value.name).toBe("login")
		expect(router.currentRoute.value.query.redirect).toBe("/orders?tab=draft")
		await router.push("/does/not/exist")
		expect(router.currentRoute.value.name).toBe("login")
		expect(fetch).not.toHaveBeenCalled()
	})

	it("shows not found for unknown paths", async () => {
		const router = makeRouter()
		await router.push("/does/not/exist")
		expect(router.currentRoute.value.name).toBe("not-found")
		expect(router.currentRoute.value.path).toBe("/does/not/exist")
	})

	it("shows Fusion's Access Denied when the access check fails", async () => {
		const router = makeRouter()
		await router.push("/reports?tab=1")
		expect(router.currentRoute.value.name).toBe("access-denied")
		await router.push("/reports/ZZ%20E2E%20Customer?tab=1")
		expect(router.currentRoute.value.name).toBe("access-denied")
	})

	it("redirects old Fusion URLs to their portal routes", async () => {
		const boot = useBootStore()
		boot.permissions = { "YRP Sales Order": { read: true, create: true, write: true }, "YRP Delivery Note": { read: true, write: true }, "YRP Stock Entry": { read: true } }
		boot.policy = ["routePolicies.orderCreate", "routePolicies.orderEdit", "routePolicies.packingSlipEdit"]
		const router = makeRouter()
		await router.push("/orders/new-order?customer=C-1")
		expect(router.currentRoute.value.fullPath).toBe("/orders/new?customer=C-1")
		await router.push("/orderedit/SO-1")
		expect(router.currentRoute.value.fullPath).toBe("/orders/SO-1/edit")
		await router.push("/edit-ps/PS-1")
		expect(router.currentRoute.value.name).toBe("packing-slip-edit")
		expect(router.currentRoute.value.params.name).toBe("PS-1")
		for (const path of ["/analytics", "/analytics/group/1", "/analytics/report/9"]) {
			expect(router.resolve(path).matched.at(-1).redirect).toEqual({ path: "/accounts", query: { tab: "collection" } })
		}
		expect(router.resolve("/item-price").name).toBe("item-price")
		expect(router.resolve("/stock/SE 1").matched.at(-1).redirect(router.resolve("/stock/SE 1"))).toEqual({ path: "/stock/entries/SE%201", query: {} })
	})

	it("allows Access Denied without authentication", async () => {
		useBootStore().user = "Guest"
		const router = makeRouter()
		await router.push("/access-denied")
		expect(router.currentRoute.value.name).toBe("access-denied")
	})

	it.each(["", "?tab=Verified"])("preserves the legacy credit-note policy through its detail redirect%s", async (query) => {
		const boot = useBootStore()
		boot.permissions = { "EYP Return Goods": { read: true } }
		boot.policy = ["pages.returnGoods", "routePolicies.returnGoodsDetail", "components.returnGoodsTabs.draft"]
		const router = makeRouter()
		await router.push(`/return_goods/credit_note/RG-00262${query}`)
		expect(router.currentRoute.value.name).toBe("access-denied")
		boot.policy.push("routePolicies.returnGoodsCreditNote")
		await router.push(`/return_goods/credit_note/RG-00262${query}`)
		expect(router.currentRoute.value.name).toBe("return-goods-detail")
		expect(router.currentRoute.value.params.name).toBe("RG-00262")
	})

	it("always allows the public login route for guests", async () => {
		useBootStore().user = "Guest"
		const router = makeRouter()
		await router.push("/login")
		expect(router.currentRoute.value.name).toBe("login")
	})

	it("sends a signed-in user away from login to the Fusion landing route, ignoring a redirect", async () => {
		const boot = useBootStore()
		boot.landing = "/orders"
		boot.permissions = { "YRP Sales Order": { read: true } }
		boot.policy = ["pages.orders", "components.orderTabs.operations"]
		const router = makeRouter()
		await router.push("/login")
		expect(router.currentRoute.value.path).toBe("/orders")
		await router.push("/login?redirect=/packing-slips")
		expect(router.currentRoute.value.path).toBe("/orders")
	})

	it("lands on home when the landing workspace has no tab built for the user yet", async () => {
		// Stock User + Report User: Fusion lands on /orders for its report tabs, which are not built yet.
		const boot = useBootStore()
		boot.landing = "/orders"
		boot.permissions = { "YRP Sales Order": { read: true } }
		boot.policy = ["pages.orders", "navigation.orders", "components.orderTabs.pendingItemReport"]
		const router = makeRouter()
		await router.push("/login")
		expect(router.currentRoute.value.name).toBe("home")
		expect(getLandingRoute(router)).toBe("/")
	})
})
