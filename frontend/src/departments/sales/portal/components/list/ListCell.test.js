import { beforeEach, describe, expect, it, vi } from "vitest"
import { createSSRApp } from "vue"
import { renderToString } from "vue/server-renderer"
import { createMemoryHistory, createRouter } from "vue-router"
import { createPinia, setActivePinia } from "pinia"
import { useBootStore } from "@/stores/boot"
import { clearCustomerStatuses, loadCustomerStatuses } from "@/components/customer/status"
import ListCell from "./ListCell.vue"

async function render(column, row) {
	const pinia = createPinia()
	setActivePinia(pinia)
	useBootStore().permissions = { Customer: { read: true } }
	const app = createSSRApp(ListCell, { column, row })
	app.use(pinia)
	const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: {} }, { path: "/packing-slips/:name", name: "packing-slips-detail", component: {} }] })
	app.use(router)
	await router.push("/")
	await router.isReady()
	return renderToString(app)
}

describe("ListCell", () => {
	beforeEach(() => setActivePinia(createPinia()))

	it("renders a Customer link column through the customer tooltip", async () => {
		clearCustomerStatuses()
		const status = { credit: { key: "sd-clear" }, payment: { key: "solid-info" } }
		vi.stubGlobal(
			"fetch",
			vi.fn(async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => ({ message: { statuses: [status.credit, status.payment], customers: { "CUST-1": [0, 1] } } }) })),
		)
		await loadCustomerStatuses()
		const html = await render({ fieldname: "customer", type: "link", doctype: "Customer" }, { customer: "CUST-1" })
		expect(html).toContain("data-customer-name")
		expect(html).toContain("show customer details")
	})

	it("renders the customer column type through the customer tooltip", async () => {
		const column = { fieldname: "customer_name", type: "customer", customerField: "customer" }
		const html = await render(column, { customer: "CUST-1", customer_name: "Ravi Traders" })
		expect(html).toContain("data-customer-name")
		expect(html).toContain("Ravi Traders")
		expect(html).toContain("CUST-1")
	})

	it.each([null, undefined, ""])("renders an unassigned customer (%s) without crashing the list", async (customer) => {
		const html = await render({ fieldname: "customer", type: "link", doctype: "Customer" }, { customer })
		expect(html).toContain("data-customer-name")
		expect(html).not.toContain("show customer details")
		expect(html).not.toContain(">null<")
	})

	it("renders a status as an indicator pill and other links as text", async () => {
		const status = await render({ fieldname: "status", type: "status", colors: { Paid: "green" } }, { status: "Paid" })
		expect(status).toContain('data-indicator="green"')
		const link = await render({ fieldname: "delivery_note", type: "link", doctype: "YRP Delivery Note" }, { delivery_note: "DN-1" })
		expect(link).not.toContain("data-customer-name")
		expect(link).toContain("DN-1")
	})

	it("keeps a typed report link navigable with its title and parent filters", async () => {
		const column = {
			fieldname: "packing_slip", type: "link", doctype: "YRP Delivery Note",
			route: (row) => ({ name: "packing-slips-detail", params: { name: row.packing_slip }, query: { tab: "datewise-item-packed" } }),
			routeLabel: (row) => `Open packing slip ${row.packing_slip}`,
		}
		const html = await render(column, { packing_slip: "PS-1" })
		expect(html).toContain('href="/packing-slips/PS-1?tab=datewise-item-packed"')
		expect(html).toContain('aria-label="Open packing slip PS-1"')
		expect(html).toMatch(/<a[^>]*>.*data-link-title.*PS-1.*<\/a>/)
	})

	it("shows Fusion's Partial label, coloured by the stored status", async () => {
		const column = { fieldname: "status", type: "status", labels: { "Partially Delivered": "Partial" }, colors: { "Partially Delivered": "blue" } }
		const html = await render(column, { status: "Partially Delivered" })
		expect(html).toContain('data-indicator="blue"')
		expect(html).toContain(">Partial<")
	})

	it("renders a document link in teal bold with its second line", async () => {
		const column = { fieldname: "name", type: "data", link: true, subtitle: (row) => (row.order_sheet_no ? `Sheet ${row.order_sheet_no}` : "") }
		const html = await render(column, { name: "ORD-1", order_sheet_no: 745 })
		expect(html).toContain("data-document-link")
		expect(html).toContain("text-accent")
		expect(html).toContain("Sheet 745")
		expect(await render(column, { name: "ORD-2", order_sheet_no: 0 })).not.toContain("Sheet")
	})

	it("strikes a document link through when the column says so (a cancelled stock entry)", async () => {
		const column = { fieldname: "name", type: "data", link: true, struck: (row) => row.docstatus === 2 }
		expect(await render(column, { name: "STE-1", docstatus: 2 })).toContain("line-through")
		expect(await render(column, { name: "STE-2", docstatus: 1 })).not.toContain("line-through")
	})
})
