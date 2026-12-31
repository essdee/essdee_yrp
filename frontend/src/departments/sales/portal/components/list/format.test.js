import { describe, expect, it } from "vitest"
import { lists } from "@/config/lists"
import { BILL_STATUS, getBillStatus, statusColors } from "@/config/status"
import {
	formatCell,
	formatDate,
	formatDatetime,
	formatQuantity,
	getAlign,
	getResizedWidth,
	getCardLayout,
	getCustomerProps,
	getIndicatorColor,
	getTabColumns,
	getTotalCells,
	getTotalsText,
	isCustomerColumn,
} from "./format"

const byKey = Object.fromEntries(lists.map((list) => [list.key, list]))
const column = (list, fieldname) => byKey[list].columns.find((item) => item.fieldname === fieldname)
const grandTotal = { fieldname: "grand_total", type: "currency", currencyField: "currency" }
const posting = { fieldname: "docstatus", type: "status", labels: { 0: "Draft", 1: "Submitted" }, colors: statusColors["Invoice Posting"] }

describe("cell formatting", () => {
	it("formats by column type", () => {
		const row = { transaction_date: "2026-10-06", grand_total: 125000.5, currency: "INR", per_billed: 37.5, no_of_cartons: 1200 }
		expect(formatCell(column("orders", "transaction_date"), row)).toBe("06-10-2026")
		expect(formatCell(grandTotal, row)).toBe("₹1,25,000.50")
		expect(formatCell({ fieldname: "per_billed", type: "percent" }, row)).toBe("37.5%")
		expect(formatCell(posting, { docstatus: 0 })).toBe("Draft")
		expect(formatCell(column("packing-slips", "no_of_cartons"), row)).toBe("1,200")
		expect(formatDatetime("2026-10-06 14:05:09.123")).toBe("06-10-2026 02:05:09 PM")
		expect(formatDatetime("2026-10-06T00:30:00")).toBe("06-10-2026 12:30:00 AM")
		expect(formatDatetime("2026-10-06 12:00")).toBe("06-10-2026 12:00:00 PM")
		expect(formatCell(column("orders", "sales_partner"), {})).toBe("")
	})

	it("right-aligns numbers", () => {
		expect(getAlign(grandTotal)).toBe("right")
		expect(getAlign(column("orders", "index"))).toBe("left")
		expect(getAlign(column("orders", "customer"))).toBe("left")
	})
})

describe("status indicator colours", () => {
	it("uses the configured frappe colour, else gray", () => {
		expect(getIndicatorColor(column("orders", "essdee_status"), "Draft")).toBe("orange")
		expect(getIndicatorColor(column("orders", "essdee_status"), "Closed")).toBe("red")
		expect(getIndicatorColor(posting, "Submitted")).toBe("green")
		expect(getIndicatorColor(column("retail-orders", "state"), "In Summary")).toBe("orange")
		expect(getIndicatorColor(column("orders", "essdee_status"), "Unknown")).toBe("gray")
		expect(getIndicatorColor({ colors: { Odd: "purple" } }, "Odd")).toBe("gray")
	})
})

describe("customer columns", () => {
	it("treats customer type and Customer links as customer cells", () => {
		expect(isCustomerColumn(column("orders", "customer"))).toBe(true)
		expect(isCustomerColumn(column("packing-slips", "customer_name"))).toBe(true)
		expect(isCustomerColumn({ fieldname: "customer", type: "link", doctype: "Customer" })).toBe(true)
		expect(isCustomerColumn(column("packing-slips", "set_warehouse"))).toBe(false)
	})

	it("reads the customer id and display name", () => {
		const row = { customer: "CUST-1", customer_name: "Ravi Traders" }
		expect(getCustomerProps(column("orders", "customer"), row)).toEqual({ customer: "CUST-1", label: "CUST-1" })
		expect(getCustomerProps(column("packing-slips", "customer_name"), row)).toEqual({ customer: "CUST-1", label: "Ravi Traders" })
		expect(getCustomerProps({ fieldname: "customer", type: "link", doctype: "Customer" }, row)).toEqual({ customer: "CUST-1", label: "CUST-1" })
	})
})

describe("mobile card layout", () => {
	it("maps mobile roles to card slots", () => {
		const layout = getCardLayout(byKey.orders.columns)
		expect(layout.title.fieldname).toBe("name")
		expect(layout.status.fieldname).toBe("essdee_status")
		expect(layout.subtitle.map((item) => item.fieldname)).toEqual(["customer", "city", "sales_partner"])
		expect(layout.meta.map((item) => item.fieldname)).toEqual(["transaction_date", "order_type"])
	})

	it("falls back to the first visible column for the title", () => {
		const layout = getCardLayout([
			{ fieldname: "a", mobile: "hidden" },
			{ fieldname: "b" },
		])
		expect(layout.title.fieldname).toBe("b")
	})
})

describe("tab columns", () => {
	const fields = (list, tab) => getTabColumns(byKey[list].columns, tab).map((item) => item.fieldname)

	it("adds the status column only on the All tab, as legacy did", () => {
		expect(fields("packing-slips", "packing_completed")).not.toContain("ps_status")
		expect(fields("packing-slips", "all")).toContain("ps_status")
		expect(fields("packing-slips", "invoiced")).toEqual(expect.arrayContaining(["invoice_created_at", "invoice_no", "bill_status"]))
	})

	it("uses Fusion's compact widths on the Invoiced tab", () => {
		const width = (tab, fieldname) => getTabColumns(byKey["packing-slips"].columns, tab).find((item) => item.fieldname === fieldname).width
		expect([width("all", "customer_name"), width("invoiced", "customer_name")]).toEqual([350, 280])
		expect([width("all", "transport"), width("invoiced", "transport")]).toEqual([350, 150])
	})

	it("derives the Delivery Note bill status from per_billed with its own colours", () => {
		const bill = { fieldname: "bill_status", type: "status", format: getBillStatus, colors: statusColors[BILL_STATUS] }
		const labels = [0, 40, 100].map((per_billed) => formatCell(bill, { bill_status: per_billed }))
		expect(labels).toEqual(["Not Invoiced", "Partly", "Invoiced"])
		expect(labels.map((label) => getIndicatorColor(bill, label))).toEqual(["gray", "orange", "green"])
	})
})

describe("list totals", () => {
	it("puts the label under its column and the sum under the counted column", () => {
		const totals = [{ fieldname: "no_of_cartons", label: "Total Cartons", labelColumn: "set_warehouse" }]
		const columns = [{ fieldname: "set_warehouse" }, { fieldname: "no_of_cartons" }]
		const cells = getTotalCells(totals, columns, [{ no_of_cartons: 3 }, { no_of_cartons: 2 }, { no_of_cartons: null }])
		expect(cells).toEqual({ set_warehouse: "Total Cartons:", no_of_cartons: "5" })
	})

	it("joins label and sum when the counted column is not shown", () => {
		const notes = { totals: [{ fieldname: "total_qty", label: "Total Qty", labelColumn: "set_warehouse" }], columns: [{ fieldname: "set_warehouse" }] }
		const cells = getTotalCells(notes.totals, notes.columns, [{ total_qty: 1200 }, { total_qty: 34.5 }])
		expect(cells).toEqual({ set_warehouse: "Total Qty: 1,234.5" })
		expect(getTotalsText(notes.totals, [{ total_qty: 2 }])).toEqual(["Total Qty: 2"])
	})

	it("resizes a dragged column by the pointer travel, down to 48px", () => {
		expect(getResizedWidth(140, 35.6)).toBe(176)
		expect(getResizedWidth(140, -200)).toBe(48)
	})
})

describe("Fusion decimal and date contracts", () => {
	it("preserves decimal text in matrices and obeys explicit fixed precision", () => {
		expect(formatQuantity("123456.23400")).toBe("1,23,456.23400")
		expect(formatCell({ fieldname: "qty", type: "float", precision: 3 }, { qty: 12.5 })).toBe("12.500")
	})
	it("accepts day-first dates, Date objects and datetime promotion", () => {
		expect(formatDate("14/10/2026")).toBe("14-10-2026")
		expect(formatDate(new Date(2026, 9, 14))).toBe("14-10-2026")
		expect(formatDate("14-10-2026 13:04:05")).toBe("14-10-2026 01:04:05 PM")
		expect(formatDatetime("2026-10-14")).toBe("14-10-2026 12:00:00 AM")
		expect(formatDatetime("2026-10-14T10:00:00+05:30")).toBe(formatDatetime(new Date("2026-10-14T10:00:00+05:30")))
	})
})
