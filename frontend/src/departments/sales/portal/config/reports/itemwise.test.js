import { readFileSync } from "node:fs"
import { runInNewContext } from "node:vm"
import { describe, expect, it, vi } from "vitest"
import { toReportFilters } from "@/components/report/view"
import { itemwiseCancelledReport } from "./itemwise-cancelled"
import { itemwisePendingReport } from "./itemwise-pending"
import { itemwiseReceivedReport } from "./itemwise-received"

describe("Itemwise order reports", () => {
	it("pending sends Fusion's Warehouses and combo filters, and keeps the combo filters in the drill-down", () => {
		const warehouses = ["ZZ Local Warehouse A", "ZZ Local Warehouse B"]
		const values = { warehouse: warehouses, combo: "ZZ Combo", show_combo_items: "1" }
		expect(toReportFilters(itemwisePendingReport.filters, values)).toEqual({ warehouse: warehouses, combo: "ZZ Combo", show_combo_items: 1 })
		const warehouse = itemwisePendingReport.filters.find((filter) => filter.fieldname === "warehouse")
		expect(warehouse).toMatchObject({ type: "multi-link", doctype: "Warehouse", queryKey: "leaf" })
		expect(warehouse.access).toBeTypeOf("function")
		expect(itemwisePendingReport.drilldown.keepFilters).toEqual(expect.arrayContaining(["combo", "show_combo_items"]))
	})

	it("clearing the warehouse selection sends no restriction", () => {
		expect(toReportFilters(itemwisePendingReport.filters, { warehouse: [] })).toEqual({})
	})

	it("Desk offers the same warehouse multi-select with leaf warehouse search", () => {
		const frappe = { query_reports: {}, db: { get_link_options: vi.fn(() => []) } }
		const script = new URL("../../../../essdee_yrp_partner/essdee_yrp_partner/report/itemwise_pending/itemwise_pending.js", import.meta.url)
		runInNewContext(readFileSync(script, "utf8"), { frappe, __: (label) => label })
		const warehouse = frappe.query_reports["Itemwise Pending"].filters.find((filter) => filter.fieldname === "warehouse")
		expect(warehouse).toMatchObject({ label: "Warehouses", fieldtype: "MultiSelectList" })
		warehouse.get_data("Local")
		expect(frappe.db.get_link_options).toHaveBeenCalledWith("Warehouse", "Local", { is_group: 0 })
	})

	it("each report sends the picked Item so the server runs it for that item only", () => {
		for (const report of [itemwisePendingReport, itemwiseReceivedReport, itemwiseCancelledReport]) {
			const item = report.filters.find((filter) => filter.fieldname === "item")
			expect(item).toMatchObject({ label: "Item", type: "link", doctype: "Item", queryKey: "not_variant" })
			expect(toReportFilters([item], { item: "ZZ Template" })).toEqual({ item: "ZZ Template" })
			expect(toReportFilters([item], { item: "" })).toEqual({})
		}
	})

	it("received and cancelled start sorted by Total Boxes, biggest first", () => {
		for (const report of [itemwiseReceivedReport, itemwiseCancelledReport]) {
			expect(report.defaultSort).toEqual({ fieldname: "total", order: "desc" })
		}
	})
})
