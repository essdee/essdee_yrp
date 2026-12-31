// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { createMemoryHistory, createRouter, RouterView } from "vue-router"
import OrderEditorPage from "@/pages/orders/OrderEditorPage.vue"
import { createOrder } from "@/api/orders"

vi.mock("@/api/orders", () => ({
	__v_isRef: false,
	searchTransports: vi.fn(),
	searchOrderCombos: vi.fn(),
	getOrderDefaults: vi.fn(async () => ({ uom: "Box", price_list: "Standard" })),
	getCustomerDefaults: vi.fn(async () => ({})),
	createOrder: vi.fn(async () => ({ name: "ORD-1" })),
}))
vi.mock("@/components/customer/CustomerSummaryCard.vue", () => ({ default: { render: () => null } }))
vi.mock("@/components/orders/OrderItemsEditor.vue", () => ({ default: { render: () => null } }))
vi.mock("@/components/ui/LinkInput.vue", () => ({ default: { render: () => null } }))
const granted = new Set()
vi.mock("@/permissions", () => ({ can: (key) => granted.has(key) }))

let app, router, state
const flush = async () => {
	await new Promise((resolve) => setTimeout(resolve))
	await nextTick()
}
beforeEach(async () => {
	granted.clear()
	granted.add("components.orderActions.create")
	router = createRouter({
		history: createMemoryHistory(),
		routes: [
			{ path: "/new", name: "order-new", component: OrderEditorPage },
			{ path: "/orders", name: "orders", component: { render: () => null } },
			{ path: "/orders/:name", name: "orders-detail", component: { render: () => null } },
		],
	})
	await router.push("/new")
	const root = document.createElement("div")
	document.body.append(root)
	app = createApp({ render: () => h(RouterView) }).use(createPinia()).use(router)
	app.mount(root)
	await flush()
	state = app._instance.subTree.component.subTree.component.setupState
})
afterEach(() => {
	app?.unmount()
	document.body.innerHTML = ""
	vi.clearAllMocks()
})

it("opens the new order for a user who may open orders", async () => {
	granted.add("routePolicies.orderDetail")
	await state.persistCreate()
	await flush()
	expect(createOrder).toHaveBeenCalled()
	expect(router.currentRoute.value.fullPath).toBe("/orders/ORD-1")
})

it("returns to the Orders page for a user who may not open orders", async () => {
	await state.persistCreate()
	await flush()
	expect(router.currentRoute.value.name).toBe("orders")
})
