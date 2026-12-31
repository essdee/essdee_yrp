// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { createMemoryHistory, createRouter, RouterView } from "vue-router"
import OrderEditorPage from "@/pages/orders/OrderEditorPage.vue"
import { toPayload, newOrderForm } from "./editor"

vi.mock("@/api/orders", () => ({
	__v_isRef: false,
	searchTransports: vi.fn(),
	searchOrderCombos: vi.fn(),
	getOrderEditor: vi.fn(async (name) => ({ order_name: name, customer: "CUSTOMER-A", comments: "Saved", items: [{ product: "ITEM-A", qty: { S: 4 } }], docstatus: 0 })),
	getOrderDefaults: vi.fn(async () => ({ uom: "Pieces", price_list: "Standard" })),
	getCustomerDefaults: vi.fn(async () => ({})),
}))
vi.mock("@/components/customer/CustomerSummaryCard.vue", () => ({ default: { render: () => null } }))
vi.mock("@/components/customer/CustomerName.vue", () => ({ default: { render: () => null } }))
vi.mock("@/components/orders/OrderItemsEditor.vue", () => ({ default: { render: () => null } }))
vi.mock("@/components/ui/LinkInput.vue", () => ({ default: {
	props: ["doctype", "queryKey", "filters"],
	render() { return h("div", { "data-link-doctype": this.doctype, "data-query-key": this.queryKey, "data-filters": JSON.stringify(this.filters) }) },
} }))
vi.mock("@/permissions", () => ({ can: () => true }))
let app, router, state
const flush = async () => { await new Promise((resolve) => setTimeout(resolve)); await nextTick() }
beforeEach(async () => {
	router = createRouter({ history: createMemoryHistory(), routes: [
		{ path: "/new", name: "order-new", component: OrderEditorPage },
		{ path: "/edit/:name", name: "order-edit", component: OrderEditorPage },
		{ path: "/orders", name: "orders", component: { render: () => null } },
	] })
	await router.push("/edit/ORDER-A")
	const root = document.createElement("div"); document.body.append(root)
	app = createApp({ render: () => h(RouterView) }).use(createPinia()).use(router)
	app.mount(root)
	await flush()
	state = app._instance.subTree.component.subTree.component.setupState
})
afterEach(() => { app?.unmount(); document.body.innerHTML = ""; vi.restoreAllMocks() })
it("resets all draft state when a reused edit route becomes New", async () => {
	expect(state.form.customer).toBe("CUSTOMER-A")
	expect(state.form.items).toHaveLength(1)
	await router.push("/new"); await flush()
	expect(state.form.customer).toBe("")
	expect(state.form.items).toEqual([])
	expect(state.form.order_name).toBe(null)
	expect(state.form.uom).toBe("Pieces")
	expect(state.isDirty).toBe(false)
})
it("protects dirty changes on route leave, reuse and unload, allowing confirmed discard", async () => {
	state.form.comments = "Unsaved changes"
	await nextTick()
	const confirm = vi.spyOn(window, "confirm").mockReturnValue(false)
	await router.push("/orders")
	expect(router.currentRoute.value.name).toBe("order-edit")
	await router.push("/new")
	expect(router.currentRoute.value.name).toBe("order-edit")
	const event = new Event("beforeunload", { cancelable: true }); window.dispatchEvent(event)
	expect(event.defaultPrevented).toBe(true)
	confirm.mockReturnValue(true)
	await router.push("/orders")
	expect(router.currentRoute.value.name).toBe("orders")
})
it("sends the loaded revision with order mutations", () => {
	expect(toPayload({ ...newOrderForm(), last_mod: "2026-10-13 12:00:00" }).last_mod).toBe("2026-10-13 12:00:00")
})

it("searches orderable summaries using the selected customer", async () => {
	state.form.order_type = "Secondary"
	await flush()
	const summary = document.querySelector('[data-link-doctype="YRP Retail Order Summary"]')
	expect(summary.dataset.queryKey).toBe("orderable")
	expect(JSON.parse(summary.dataset.filters)).toEqual([["customer", "=", "CUSTOMER-A"]])
})
