// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { getDispatchHistory } from "@/api/return-goods"
import DispatchHistoryDialog from "./DispatchHistoryDialog.vue"

vi.mock("@/api/return-goods", () => ({ getDispatchHistory: vi.fn() }))
let app
const rows = [
	{ item_variant: "Vest-S", size: "S", packing_slip: "PS-2", posting_date: "2026-10-02", invoice_no: "SI-2", quantity: 8, rate: 20, value: 160 },
	{ item_variant: "Vest-L", size: "L", packing_slip: "PS-1", posting_date: "2026-10-01", invoice_no: "SI-1", quantity: 5, rate: 30, value: 150 },
]
async function mount(data, props = {}) {
	getDispatchHistory.mockResolvedValue(data)
	app = createApp({ render: () => h(DispatchHistoryDialog, { name: "RG", open: true, item: { product: "Vest", product_name: "Vest" }, ...props }) }).use(createPinia())
	app.mount(document.createElement("div"))
	for (let i = 0; i < 8; i++) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
}
afterEach(() => { app?.unmount(); vi.clearAllMocks() })

it("shows variant, slip, invoice, quantity and value on separate rows", async () => {
	await mount({ rows, packing_slips: [{ packing_slip: "PS-2" }], billing_uom: "Pieces", returned_qty: 5, fully_covered: true })
	const table = document.querySelector("[data-variant-history]")
	expect([...table.querySelectorAll("th")].map((cell) => cell.textContent)).toEqual(["Item Variant", "Packing Slip", "Date", "Sales Invoice", "Qty (Pieces)", "Value"])
	const text = [...table.querySelectorAll("tbody tr")].map((row) => row.textContent)
	expect(text[0]).toContain("Vest-SPS-2")
	expect(text[0]).toContain("SI-2")
	expect(text[0]).toContain("160.00")
	expect(text[1]).toContain("Vest-LPS-1")
	expect(text[1]).toContain("150.00")
	expect(getDispatchHistory).toHaveBeenCalledWith("RG", "Vest")
})

it("uses the latest remaining rate for each size, even when they come from different slips", async () => {
	const useRate = vi.fn()
	await mount({ rows, packing_slips: [{ packing_slip: "PS-2" }], billing_uom: "Pieces" }, { canApply: true, onUseRate: useRate })
	const button = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("Use Dispatched Rate"))
	button.click()
	expect(useRate).toHaveBeenCalledWith({ product: "Vest", rates: { S: 20, L: 30 } })
})

it("shows an empty state when no dispatch remains", async () => {
	await mount({ rows: [], packing_slips: [], returned_qty: 8, fully_covered: false })
	expect(document.body.textContent).toContain("No dispatch history found")
	expect(document.querySelector("[data-variant-history]")).toBeNull()
})
