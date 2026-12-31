// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, nextTick, reactive } from "vue"
import { getVerification } from "@/api/return-goods"
import VerificationDialog from "./VerificationDialog.vue"

vi.mock("@/api/return-goods", () => ({
	getVerification: vi.fn(), downloadVerification: vi.fn(), verifyReturnGoods: vi.fn(),
}))
vi.mock("@/stores/toast", () => ({ useToastStore: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({ default: { template: "<div><slot/><slot name='footer'/></div>" } }))
let app

afterEach(() => { app?.unmount(); document.body.innerHTML = ""; vi.clearAllMocks() })

async function render(rows) {
	getVerification.mockResolvedValue({
		billing_uom: "Pieces", status: "Draft",
		items: [{ key: "item", product_name: "Item", returned_qty: 10, dispatched_qty: 20, rows }],
	})
	const root = document.createElement("div")
	document.body.append(root)
	const props = reactive({ name: "LOCAL-B080", open: false })
	app = createApp({ components: { VerificationDialog }, setup: () => ({ props }), template: "<VerificationDialog v-bind='props'/>" })
	app.mount(root)
	props.open = true
	await nextTick()
	await new Promise((resolve) => setTimeout(resolve, 0))
	return root
}

it("shows Fusion's split columns in order with invoice rate, scheme and quantity × rate amounts", async () => {
	const root = await render([
		{ item_variant: "Variant-L", uom: "Box", quantity: 2, billing_factor: 5, rate: 900,
			posting_date: "2026-10-20", source_packing_slip: "PS-NEW", source_sales_invoice: "INV-NEW",
			scheme_amount: 40, scheme_per_unit: 20 },
		{ item_variant: "Variant-S", uom: "Box", quantity: 1.5, billing_factor: 5, rate: 800,
			posting_date: "2026-10-19", source_packing_slip: "PS-OLD", source_sales_invoice: "INV-OLD",
			scheme_amount: 0, scheme_per_unit: 0 },
	])
	expect([...root.querySelectorAll("th")].map((cell) => cell.textContent)).toEqual([
		"Variant", "UOM", "Qty", "Date", "Source Packing Slip / Sales Invoice", "Rate", "Scheme", "Amount",
	])
	const rows = [...root.querySelectorAll("tbody tr")].map((row) => [...row.cells].map((cell) => cell.textContent.trim()))
	expect(rows[0]).toEqual(["Variant-L", "Box", "2", "20-10-2026", "PS: PS-NEWSI: INV-NEW", "₹900.00", "₹40.00₹20.00/unit", "₹1,800.00"])
	expect(rows[1][0]).toBe("Variant-S")
	expect(rows[1][6]).toBe("₹0.00₹0.00/unit")
	expect(rows[1][7]).toBe("₹1,200.00")
	expect(root.querySelector("tfoot").textContent).toContain("₹3,000.00")
})

it("shows the fallback invoice alongside the over-return label and keeps loose pieces unflagged", async () => {
	const root = await render([
		{ item_variant: "Variant-L", quantity: 2, uom: "Box", billing_factor: 5, rate: 900,
			is_over_return: true, source_sales_invoice: "INV-080" },
		{ item_variant: "Variant-S", quantity: 1, uom: "Pieces", billing_factor: 1, rate: 0 },
	])
	const rows = root.querySelectorAll("tbody tr")
	expect(rows[0].textContent).toContain("Over-returned")
	expect(rows[0].textContent).toContain("SI: INV-080")
	expect(rows[0].cells[3].textContent).toBe("—")
	expect(rows[0].cells[6].textContent).toBe("—")
	expect(rows[1].textContent).not.toContain("Over-returned")
	expect(rows[1].cells[4].textContent).toBe("—")
	expect(root.textContent).toContain("Some chunks have no qualifying Sales Invoice")
})

it("spans all eight columns when there are no split rows", async () => {
	const root = await render([])
	expect(root.querySelector("tbody td").colSpan).toBe(8)
	expect(root.querySelector("tbody").textContent).toContain("No split rows.")
	expect(root.querySelector("tfoot")).toBeNull()
})
