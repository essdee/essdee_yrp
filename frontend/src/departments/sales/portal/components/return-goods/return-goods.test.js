import { beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { formatCurrency } from "@/components/list/format"
import { getTabForStatus } from "@/config/lists/return-goods"
import { workspaces } from "@/config/workspaces"
import { reports } from "@/config/reports"
import { useBootStore } from "@/stores/boot"
import { getVisibleTabs } from "@/config/workspaces/tabs"
import { routes } from "@/router/routes"
import { emptyForm, getFormTotals, toPayload, validateForm } from "./form"
import { getChecklistTotals, getConfirm, getEstimate, getFields, getPriceGroups, getRateRows, hasAllRates, signedAmount, toRates } from "./return-goods"

const LINES = [
	{ item_variant: "VEST-S", product: "VEST", product_name: "Vest", size: "S", uom: "Box", quantity: 1, rate: 100, billing_factor: 5 },
	{ item_variant: "VEST-S", product: "VEST", product_name: "Vest", size: "S", uom: "Box", quantity: 1, rate: 300, billing_factor: 5 },
	{ item_variant: "VEST-M", product: "VEST", product_name: "Vest", size: "M", uom: "Nos", quantity: 3, rate: 10, billing_factor: 1 },
]

describe("EYP Return Goods pricing", () => {
	it("groups dispatch rows per size and UOM at their average billing-UOM rate", () => {
		const groups = getPriceGroups(LINES)
		expect(groups.map((group) => [group.key, group.quantity, group.billing_qty, group.unit_rate])).toEqual([
			["VEST-S__Box", 2, 10, 40],
			["VEST-M__Nos", 3, 3, 10],
		])
	})

	it("estimates the Credit Note from the edited rates, deductions and tax", () => {
		const groups = getPriceGroups(LINES)
		const estimate = getEstimate(groups, { "VEST-S__Box": 50 }, [{ amount: 20 }, { amount: -5 }], 18)
		expect(estimate).toEqual({ cnValue: 530, totalDeductions: 15, finalCn: 515, total: 533 })
		expect(toRates(groups, { "VEST-S__Box": "50", "VEST-M__Nos": 10 })).toEqual([{ item_variant: "VEST-S", uom: "Box", rate: 50 }])
	})

	it("keeps untouched groups exact although their shown rate is rounded", () => {
		// 1,000 boxes at 100 a box, six pieces each: 16.67 a piece shown, 100,000 kept.
		const groups = getPriceGroups([{ item_variant: "V", product: "P", uom: "Box", quantity: 1000, rate: 100, billing_factor: 6 }])
		const rates = { [groups[0].key]: groups[0].unit_rate }
		expect(groups[0].unit_rate).toBe(16.67)
		expect(getEstimate(groups, rates, [], 0).cnValue).toBe(100000)
		expect(toRates(groups, rates)).toEqual([])
	})

	it("allows a zero rate but not a blank or negative one", () => {
		const groups = getPriceGroups(LINES)
		expect(hasAllRates(groups, { "VEST-S__Box": 0 })).toBe(true)
		expect(hasAllRates(groups, { "VEST-S__Box": "" })).toBe(false)
		expect(hasAllRates(groups, { "VEST-M__Nos": -1 })).toBe(false)
		expect([signedAmount(20), signedAmount(-5)]).toEqual([`- ${formatCurrency(20)}`, `+ ${formatCurrency(5)}`])
	})
})

describe("EYP Return Goods size-wise rates", () => {
	const grid = {
		size_types: { T: [{ slot: "size1", label: "S" }, { slot: "size2", label: "M" }] },
		groups: [{ product: "VEST", product_name: "Vest", size_type: "T", uom: "Box" }, { product: "VEST", product_name: "Vest", size_type: "T", uom: "Nos" }],
	}

	it("gives one row per item with each size's price groups in every UOM", () => {
		const groups = getPriceGroups([...LINES, { ...LINES[2], uom: "Box", billing_factor: 5 }])
		const [row] = getRateRows(grid, groups)
		expect([row.product, row.cells.slice(0, 3)]).toEqual(["VEST", [["VEST-S__Box"], ["VEST-M__Nos", "VEST-M__Box"], null]])
	})

	it("falls back to the per-group table when a priced line has no size slot", () => {
		const groups = getPriceGroups([...LINES, { item_variant: "CAP", product: "CAP", size: null, uom: "Nos", quantity: 1, rate: 5, billing_factor: 1 }])
		expect(getRateRows(grid, groups)).toBeNull()
	})
})

describe("EYP Return Goods detail", () => {
	it("shows only the facts the entry has, in Fusion's order with its icons and a plain Type", () => {
		const fields = getFields({ customer: "C-1", customer_name: "Ravi", type: "Bill Shift", lr_number: "LR-1", credit_note: null })
		expect(fields.map((field) => field.label)).toEqual(["Customer", "Type", "LR Number"])
		expect(fields.map((field) => field.icon)).toEqual(["bank", undefined, "fileText"])
		expect(fields[1]).toEqual({ label: "Type", value: "Bill Shift" })
	})

	it("keeps Fusion's confirm texts", () => {
		const detail = { name: "RG-1", return_packing_slip: "PS-1", exchange_packing_slip: "PS-2", exchange_ps_invoice_no: "SI-9" }
		expect(getConfirm("verify", detail)).toMatchObject({ title: "Verify Return Goods", message: "Verify RG-1? This will mark it Verified.", success: ["Verified", "RG-1 has been verified"] })
		expect(getConfirm("cancelExchangePS", detail).message).toBe('This will first cancel the invoice (SI-9) and then cancel Exchange PS "PS-2". Continue?')
		expect(getConfirm("cancelReturnPS", detail)).toMatchObject({ danger: true, failTitle: "Action Failed" })
	})

	it("keeps a fully deducted Credit Note at zero", () => {
		const totals = getChecklistTotals({ cn_value: 100, final_cn_value: 0, deductions: [{ amount: 100 }] }, {}, [])
		expect([totals.finalCnValue, totals.grandTotal]).toEqual([0, 0])
	})

	it("totals the checklist against the party bill", () => {
		const detail = { cn_value: 300, final_cn_value: 280, cn_total_taxes: 0, cn_grand_total: 0, deductions: [{ amount: 20 }] }
		const totals = getChecklistTotals(detail, { checklist_tax_amount: 12, checklist_party_bill_value: 400 }, [{ label: "Freight", amount: 8 }])
		expect(totals).toEqual({ itemsTotal: 300, finalCnValue: 280, taxAmount: 12, grandTotal: 292, totalDeductions: 28, difference: 108 })
	})

	it("opens a document's own status tab", () => {
		expect([getTabForStatus("CN Approved"), getTabForStatus("Pending For Approval"), getTabForStatus("Cancelled")]).toEqual(["approved", "pending_approval", "all"])
	})
})

describe("EYP Return Goods form", () => {
	const line = { product: "VEST", product_name: "Vest", uom: "Box", carton_no: 1, comment: "", qty: { S: 2, M: 0 } }
	const filled = () => ({
		...emptyForm(),
		customer: "C-1",
		warehouse: "W-1",
		transport: "T-1",
		lr_number: "LR",
		lr_date: "2026-10-09",
		received_date: "2026-10-09",
		opened_at: "2026-10-10",
		verified_by: "Packer",
		no_of_cartons: 1,
		items: [{ ...line }],
	})

	it("checks the fields in Fusion's order and words", () => {
		expect(validateForm(emptyForm())).toBe("Please select a customer")
		expect(validateForm({ ...filled(), no_of_cartons: 0 })).toBe("Please enter valid number of cartons")
		expect(validateForm({ ...filled(), items: [{ ...line, carton_no: 0 }] })).toBe("Please enter valid carton no for Vest")
		expect(validateForm({ ...filled(), items: [{ ...line, qty: { S: 0 } }] })).toBe("Please enter quantity for Vest")
		expect(validateForm(filled())).toBe("")
	})

	it("sends only sizes with a quantity, and Fusion's dates", () => {
		const payload = toPayload(filled())
		expect(payload.items[0].qty).toEqual({ S: 2 })
		expect([payload.received_date, payload.opened_at, toPayload(emptyForm()).received_date]).toEqual(["2026-10-09", "2026-10-10", null])
		const saved = emptyForm({ received_date: "2026-10-09 00:00:00", opened_at: null, deductions: [], items: [] })
		expect([saved.received_date, saved.opened_at]).toEqual(["2026-10-09", ""])
	})

	it("totals the entered boxes and loose pieces", () => {
		const lines = [{ ...line, uom: "Box" }, { ...line, uom: "Pieces", qty: { S: 4, M: "" } }]
		expect(getFormTotals(lines, "Box")).toEqual({ boxes: 2, pieces: 4 })
	})
})

describe("EYP Return Goods workspace", () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		useBootStore().reports = reports.map((report) => report.key)
	})
	const workspace = workspaces.find((item) => item.key === "return-goods")

	it("has Fusion's eight status tabs and the Item Report", () => {
		expect(workspace.tabs.map((tab) => tab.label)).toEqual(["Draft", "Verified", "Credit Note", "Pending Approval", "Approved", "Rejected", "Processed", "All", "Item Report"])
	})

	it("shows the tabs only with the page policy and EYP Return Goods read", () => {
		const boot = useBootStore()
		boot.policy = ["pages.returnGoods"]
		expect(getVisibleTabs(workspace)).toEqual([])
		boot.permissions = { "EYP Return Goods": { read: true } }
		expect(getVisibleTabs(workspace).map((tab) => tab.key)).toContain("draft")
		expect(getVisibleTabs(workspace).map((tab) => tab.key)).not.toContain("item_report")
	})

	it("routes create and edit before the detail dialog, and the old credit note link", () => {
		const shell = routes.find((route) => route.path === "/")
		const page = shell.children.find((route) => route.name === "return-goods")
		expect(page.alias).toEqual(["return_goods"])
		expect(page.children.map((route) => route.path).slice(0, 3)).toEqual(["create", "edit/:name", ":name"])
		const redirect = shell.children.find((route) => route.path === "return_goods/credit_note/:name")
		expect(redirect.redirect({ params: { name: "RG-1" }, query: {} })).toEqual({ name: "return-goods-detail", params: { name: "RG-1" }, query: { action: "credit-note" } })
	})
})

it("totals dispatch splits separately for boxes and pieces", async () => {
	const { getReturnTotals } = await import("./return-goods")
	expect(getReturnTotals({ grid: { groups: [{}, {}] }, line_items: [
		{ quantity: 2, rate: 50, uom: "Box" }, { quantity: 1, rate: 80, uom: "Boxes" }, { quantity: 3, rate: 10, uom: "Nos" },
	] })).toEqual({ items: 2, boxes: 3, pieces: 3, boxAmount: 180, pieceAmount: 30 })
})
