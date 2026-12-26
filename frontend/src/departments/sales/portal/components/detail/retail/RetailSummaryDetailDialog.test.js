// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { RouterView, createMemoryHistory, createRouter } from "vue-router"
import { getRetailOrder, getRetailSummary } from "@/api/retail"
import { gridFixture } from "@/components/detail/grid/fixture"
import RetailSummaryDetailDialog from "./RetailSummaryDetailDialog.vue"

vi.mock("@/api/retail", async (importOriginal) => ({ ...(await importOriginal()), getRetailSummary: vi.fn(), getRetailOrder: vi.fn() }))

const [product] = gridFixture.groups
const SUMMARY = {
	doc: { name: "RS-1", customer: "C-1", docstatus: 0 },
	names: { customer_name: "Distributor" },
	orders: [{ name: "RO-1" }, { name: "RO-2" }],
	grid: { size_types: gridFixture.size_types, groups: [{ ...product, customer_stock: { "75 cm": 1 }, company: { "75 cm": 1 } }] },
	orders_grid: { size_types: gridFixture.size_types, groups: [{ ...product, key: "1", retail_order: "RO-1", retailer: "Shop A", dealer_qty: {} }, { ...product, key: "2", retail_order: "RO-2", retailer: "Shop B", dealer_qty: {} }] },
}
let app = null

async function settle() {
	for (let step = 0; step < 5; step += 1) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
}

describe("retail order summary dialog", () => {
	beforeEach(() => vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} }))
	afterEach(() => app?.unmount())

	it("shows the summarized quantities, each order's lines, and opens a clicked order", async () => {
		getRetailSummary.mockResolvedValue(SUMMARY)
		getRetailOrder.mockResolvedValue({ doc: { name: "RO-2", state: "In Summary" }, names: {}, grid: { size_types: {}, groups: [] } })
		const router = createRouter({
			history: createMemoryHistory(),
			routes: [{ path: "/retail-summaries/:name", name: "retail-summaries-detail", component: RetailSummaryDetailDialog, meta: { list: { key: "retail-summaries" } } }],
		})
		await router.push("/retail-summaries/RS-1")
		app = createApp({ render: () => h(RouterView) }).use(router).use(createPinia())
		app.mount(document.createElement("div"))
		await settle()
		const quantities = document.body.querySelector("[data-summary-quantities]")
		expect([...quantities.querySelectorAll("[data-quantity-row]")].map((row) => row.textContent)).toEqual([
			expect.stringContaining("Requested"),
			expect.stringContaining("Dealer Stock"),
			expect.stringContaining("Company Qty"),
		])
		const rows = document.body.querySelectorAll("[data-summary-orders] [data-grid-row]")
		expect([...rows].map((row) => row.textContent)).toEqual([expect.stringContaining("RO-1"), expect.stringContaining("RO-2")])
		rows[1].click()
		await settle()
		expect(getRetailOrder).toHaveBeenCalledWith("RO-2")
		expect(router.currentRoute.value.fullPath).toBe("/retail-summaries/RS-1")
	})
})
