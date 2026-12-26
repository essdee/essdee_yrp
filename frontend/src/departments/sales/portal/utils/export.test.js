import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { lists } from "@/config/lists"

const downloadList = vi.fn()
vi.mock("@/api/reports", () => ({ downloadList: (...args) => downloadList(...args) }))
const { downloadTable, toTable } = await import("./export")
const { filterReportRows } = await import("@/components/list/format")

const orders = lists.find((list) => list.key === "orders")

describe("list export", () => {
	it("keeps the packing slip worksheet name separate from its dated filename", async () => {
		setActivePinia(createPinia())
		const packing = lists.find((list) => list.key === "packing-slips")
		await downloadTable({ title: packing.export.title("draft", "2026-10-20"), sheetTitle: packing.export.sheetTitle,
			fileFormat: "xlsx", columns: packing.export.columns, rows: [{ name: "SD-2627-05211", no_of_cartons: 3 }] })
		expect(downloadList.mock.calls[0][0].sheetTitle).toBe("Packing Slips")
		expect(downloadList.mock.calls[0][0].title).toBe("Packing_Slips_Draft_2026-10-20")
	})

	beforeEach(() => downloadList.mockReset())

	it("builds Fusion's sheet: header labels, serial numbers, display text and Fusion customer IDs", () => {
		const rows = [
			{ name: "SO-1", transaction_date: "2026-10-06", creation: "2026-10-06 09:30:00", customer: "C-1", customer_name: 'Ravi "R" Traders', city: "Tiruppur, TN", status: "Draft", essdee_status: "Draft" },
			{ name: "SO-2", customer: "C-2", customer_name: "Anu", status: "To Deliver", essdee_status: "Fresh", commitment_level_label: "L1" },
		]
		const table = toTable(orders.columns, rows)
		expect(table.columns.map((column) => column.label)).toEqual(["S.No", "Order", "Order Date", "Entry Date", "Customer", "City", "Price List", "Sales Partner", "Order Type", "Status", "Level", "Comments"])
		expect(table.columns[0].type).toBe("int")
		expect(table.rows[0]).toEqual([1, "SO-1", "06-10-2026", "06-10-2026 09:30:00 AM", "C-1", "Tiruppur, TN", null, null, null, "Draft", null, null])
		expect(table.rows[1][0]).toBe(2)
		expect(table.rows[1][4]).toBe("C-2")
	})

	it("keeps numbers numeric and labels status values", () => {
		const columns = [
			{ fieldname: "total", label: "Amount", type: "currency" },
			{ fieldname: "docstatus", label: "Status", type: "status", labels: { 0: "Draft" } },
		]
		expect(toTable(columns, [{ total: "1250.5", docstatus: 0 }]).rows).toEqual([[1250.5, "Draft"]])
	})

	it("sends the table to the server writer with title and format", async () => {
		await downloadTable({ title: "Orders Pending", fileFormat: "pdf", columns: [{ fieldname: "name", label: "Order", type: "data" }], rows: [{ name: "SO-1" }] })
		expect(downloadList).toHaveBeenCalledWith({ title: "Orders Pending", fileFormat: "pdf", columns: [{ label: "Order", type: "data" }], rows: [["SO-1"]] })
	})

	it("preserves searched LR serials, numeric amounts and the legacy worksheet headers", async () => {
		const lr = lists.find((list) => list.key === "lr-entries")
		await downloadTable({ title: "LR_Entry_Report_2026-10-20", sheetTitle: lr.export.sheetTitle, fileFormat: "xlsx",
			columns: lr.export.columns, rows: [{ name: "INV24/25-01208", customer: "PARWATI GARMENTS", customer_name: "Display title", grand_total: 160825.5 }], rowNumbers: [202] })
		const payload = downloadList.mock.calls[0][0]
		expect(payload.sheetTitle).toBe("LR Entry Report")
		expect(payload.columns[0].label).toBe("S No")
		expect(payload.columns[5].label).toBe("No of Cartons")
		expect(payload.columns[4].type).toBe("number")
		expect(payload.rows[0].slice(0, 5)).toEqual([202, "INV24/25-01208", null, "PARWATI GARMENTS", 160825.5])
	})

	it("matches LR invoice IDs and displayed dates without fuzzy cross-cell matches", () => {
		const rows = [{ name: "INV24/25-01208", posting_date: "2024-04-30" }, { name: "INV24/25-01197", packing_slip_number: "SD-2425-01208" }]
		expect(filterReportRows(rows, " INV24/25-01208 ")).toEqual([rows[0]])
		expect(filterReportRows(rows, "30-04-2024")).toEqual([rows[0]])
		expect(filterReportRows(rows, "LOCAL-PARITY-NO-MATCH")).toEqual([])
		expect(filterReportRows(rows, "")).toEqual(rows)
	})

	it("offers PDF on the orders and LR lists, as Fusion", () => {
		expect(orders.export.formats).toEqual(["xlsx", "pdf"])
		expect(orders.export.title("pending")).toBe("Orders Pending")
		expect(orders.export.title("all")).toBe("Orders")
		expect(lists.find((item) => item.key === "lr-entries").export.formats).toEqual(["xlsx", "pdf"])
		for (const list of lists.filter((item) => item.export && !["orders", "lr-entries"].includes(item.key))) expect(list.export.formats).toBeUndefined()
	})
})
