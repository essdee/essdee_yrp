import { expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { orderExportColumns } from "./export"
import { ordersList } from "@/config/lists/orders"
import { toTable } from "@/utils/export"

const row = { name: "ORD-058376", order_sheet_no: 0, transaction_date: "2026-10-20", creation: "2026-10-20 17:33:56.507614", customer: "GAYATHRI DRESSES,", customer_name: "GAYATHRI DRESSES,", city: "SHAMGARH", selling_price_list: "Winter", sales_partner: "G.M. Sales (MP)", order_type: "Secondary", essdee_status: "Fresh", commitment_level_label: null, comments: "LOCAL-PARITY-B032" }

it("exports Fusion's sheet number, local minute precision and missing marker", () => {
	const table = toTable(orderExportColumns(ordersList.columns, true), [row])
	expect(table.columns.map((column) => column.label)).toEqual(["S.No", "Order Sheet No", "Order Date", "Entry Date", "Customer", "City", "Price List", "Sales Partner", "Order Type", "Status", "Level", "Comments"])
	expect(table.rows).toEqual([[1, "0", "20-10-2026", "20-10-2026 (17:33)", "GAYATHRI DRESSES,", "SHAMGARH", "Winter", "G.M. Sales (MP)", "Secondary", "Fresh", "---", "LOCAL-PARITY-B032"]])
})

it("omits internal levels, preserves blank text and uses page-local serials", () => {
	const table = toTable(orderExportColumns(ordersList.columns, false), [{ ...row, order_sheet_no: 42, comments: "" }, row])
	expect(table.columns.map((column) => column.label)).not.toContain("Level")
	expect(table.rows[0][1]).toBe("42")
	expect(table.rows[0].at(-1)).toBe("")
	expect(table.rows[1][0]).toBe(2)
	setActivePinia(createPinia())
	expect(ordersList.export.columns[1].fieldname).toBe("order_sheet_no")
})

it("exports the stored customer identity rather than a differently spaced display name", () => {
	const table = toTable(orderExportColumns(ordersList.columns, true), [{ ...row, customer: "TULSI TRADERS", customer_name: "TULSI TRADERS " }])
	expect(table.rows[0][4]).toBe("TULSI TRADERS")
})
