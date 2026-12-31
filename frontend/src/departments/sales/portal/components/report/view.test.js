import { beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { canAccessItem } from "@/permissions"
import { useBootStore } from "@/stores/boot"
import { reportConfigs } from "@/config/reports"
import { monthStart } from "@/config/reports/dates"
import { getCountText, getDrilldownFilters, getNextSort, getSummaryTiles, toReportFilters, toViewColumns, getGeneratedText } from "./view"

describe("server report view helpers", () => {
	it("maps the date range and links onto the report's own filters", () => {
		const { filters } = reportConfigs["retail-demand"]
		const values = { order_date: ["2026-10-01", "2026-10-07"], customer: "CUST-1", uom: "" }
		expect(toReportFilters(filters, values)).toEqual({ from_date: "2026-10-01", to_date: "2026-10-07", customer: "CUST-1" })
		expect(monthStart(new Date(2026, 9, 7))).toBe("2026-10-01")
	})

	it("shows server columns through the list cell kit and hides internal ones", () => {
		const columns = toViewColumns([
			{ fieldname: "customer_name", label: "Customer", type: "customer", width: 200, customer_field: "customer" },
			{ fieldname: "customer", label: "Customer", type: "link", options: "Customer", hidden: true },
		])
		expect(columns).toEqual([{ fieldname: "customer_name", label: "Customer", type: "customer", width: 200, sortable: true, lines: undefined, align: undefined, indicator: undefined, empty: undefined, doctype: undefined, customerField: "customer" }])
	})

	it("formats an amount in its row's currency", () => {
		const [column] = toViewColumns([{ fieldname: "grand_total", label: "Grand Total", type: "currency", currency_field: "currency" }])
		expect(column.currencyField).toBe("currency")
	})

	it("strikes a cell through when its row's named flag is set", () => {
		const [column, plain] = toViewColumns([
			{ fieldname: "item_name", label: "Item Name", type: "text", struck: "is_deprecated" },
			{ fieldname: "qty", label: "Quantity", type: "float" },
		])
		expect([column.struck({ is_deprecated: 1 }), column.struck({ is_deprecated: 0 }), plain.struck]).toEqual([true, false, undefined])
	})

	it("sends Itemwise Pending category values and the cut sizes check as report filters", () => {
		const { filters } = reportConfigs["itemwise-pending"]
		const values = { order_type: "Primary", categories: { Season: ["S1"] }, show_cut_sizes_only: "1", sort_by: "" }
		expect(toReportFilters(filters, values)).toEqual({ order_type: "Primary", categories: { Season: ["S1"] }, show_cut_sizes_only: 1 })
	})

	it("opens an item's customerwise drill-down with the parent's partner, customer and order type", () => {
		const { drilldown, filters } = reportConfigs["itemwise-pending"]
		const parent = toReportFilters(filters, { customer: "CUST-1", order_type: "Primary", categories: { Season: ["S1"] } })
		const row = { item: "ZZ Vest", item_name: "ZZ Vest Name" }
		expect(getDrilldownFilters(drilldown, row, parent)).toEqual({ customer: "CUST-1", order_type: "Primary", item: "ZZ Vest" })
		expect(drilldown.report.key).toBe("customerwise-pending")
		expect(drilldown.title(row)).toBe("ZZ Vest Name Pending Order Details")
		expect(getCountText(1200, "item")).toBe("1,200 items")
	})

	it("opens a received item's order details with the parent's dates, partner, customer and order type", () => {
		const { drilldown, filters } = reportConfigs["itemwise-received"]
		const parent = toReportFilters(filters, { order_date: ["2026-09-08", "2026-10-08"], customer: "CUST-1", item_columns: ["Season"], categories: { Season: ["S1"] } })
		const row = { item: "ZZ Vest", item_name: "ZZ Vest Name" }
		expect(getDrilldownFilters(drilldown, row, parent)).toEqual({ from_date: "2026-09-08", to_date: "2026-10-08", customer: "CUST-1", item: "ZZ Vest" })
		expect(drilldown.report.key).toBe("customerwise-received")
		expect(drilldown.title(row)).toBe("ZZ Vest Name Order Details")
	})

	it("opens a cancelled item's order details with the parent's dates, partner, customer, order type and reason", () => {
		const { drilldown, filters } = reportConfigs["itemwise-cancelled"]
		const parent = toReportFilters(filters, { order_date: ["2026-09-08", "2026-10-08"], cancel_reason: "Other", categories: { Season: ["S1"] } })
		const row = { item: "ZZ Vest", item_name: "ZZ Vest Name" }
		expect(getDrilldownFilters(drilldown, row, parent)).toEqual({ from_date: "2026-09-08", to_date: "2026-10-08", cancel_reason: "Other", item: "ZZ Vest" })
		expect(drilldown.report.key).toBe("customerwise-cancelled")
		expect(drilldown.title(row)).toBe("ZZ Vest Name Order Details")
	})

	it("selects pending lines by order row, pick listed ones first, in Fusion's own dialog", () => {
		const { drilldown } = reportConfigs["itemwise-pending"]
		const { selection } = drilldown.report
		expect([selection.key({ so_details: "r1,r2" }), selection.preselect({ pick_listed: 1 }), selection.preselect({ pick_listed: 0 })]).toEqual(["r1,r2", true, false])
		expect(drilldown.report.alwaysFresh).toBe(true)
		expect(typeof drilldown.dialog).toBe("function")
	})

	it("loads packing slip wise details only for a customer or all customers, never sending the check", () => {
		const packing = reportConfigs["datewise-item-packed"].drilldown.modes.find((mode) => mode.key === "packing")
		const { report } = packing
		expect([report.runWhen({}), report.runWhen({ customer: "C1" }), report.runWhen({ all_customers: "1" })]).toEqual([false, true, true])
		expect(report.idleText).toBe("Select a customer or enable all customer details.")
		expect(toReportFilters(report.filters, { customer: "C1", all_customers: "1" })).toEqual({ customer: "C1" })
		expect(report.links.packing_slip.route("PS-1")).toEqual({ name: "packing-slips-detail", params: { name: "PS-1" } })
		expect(report.links.packing_slip.label("PS-1")).toBe("Open packing slip PS-1")
	})

	it("sends the survey's lists and leaves item columns out until itemwise comparison is on", () => {
		const { filters } = reportConfigs["order-survey"]
		const values = { dates: ["2025-10-08", "2026-10-08"], customer_list: ["C1"], item_list: ["VEST"], item_columns: ["Season"] }
		expect(toReportFilters(filters, values)).toEqual({ from_date: "2025-10-08", to_date: "2026-10-08", customer_list: ["C1"], item_list: ["VEST"] })
		expect(toReportFilters(filters, { ...values, itemwise: "1" })).toMatchObject({ itemwise: 1, item_columns: ["Season"] })
		expect(filters.filter((filter) => filter.toolbar).map((filter) => filter.fieldname)).toEqual(["itemwise", "item_columns"])
		expect(reportConfigs["order-survey"].manualRun).toBe(true)
	})

	it("cycles a column sort ascending, descending, then off", () => {
		expect(getNextSort(null, "qty")).toEqual({ fieldname: "qty", order: "asc" })
		expect(getNextSort({ fieldname: "qty", order: "asc" }, "qty")).toEqual({ fieldname: "qty", order: "desc" })
		expect(getNextSort({ fieldname: "qty", order: "desc" }, "qty")).toBeNull()
	})
})

describe("Itemwise Pending filters", () => {
	beforeEach(() => setActivePinia(createPinia()))

	const visible = () => reportConfigs["itemwise-pending"].filters.filter(canAccessItem).map((filter) => filter.fieldname)
	const common = ["sales_partner", "customer", "order_type", "pending_order_categorization", "combo", "item", "item_columns", "categories", "show_combo_items"]
	const withSort = [...common.slice(0, 5), "sort_by", "sort_direction", ...common.slice(5)]

	it("offers Sort By to Fusion internal users (Sales User, Sales Manager, Report User), not to partners", () => {
		expect(visible()).toEqual(common)
		useBootStore().policy = ["components.orderActions.viewInternalPendingFields"]
		expect(visible()).toEqual(withSort)
		const [sortBy, direction] = reportConfigs["itemwise-pending"].filters.filter((filter) => filter.fieldname.startsWith("sort_"))
		expect([sortBy.placeholder, ...sortBy.options, direction.placeholder, ...direction.options]).toEqual(["Order", "Stock", "Highest first", "Lowest first"])
	})

	it("offers warehouses to internal users and cut sizes to YRP Bin readers", () => {
		useBootStore().policy = ["components.orderActions.viewInternalPendingFields"]
		useBootStore().isInternal = true
		useBootStore().permissions = { "YRP Bin": { read: true } }
		expect(visible()).toEqual([...withSort.slice(0, 7), "warehouse", ...withSort.slice(7), "show_cut_sizes_only"])
	})
})

describe("summary tiles", () => {
	it("shows a tile's column total over the visible rows, else the server value", () => {
		const summary = [
			{ key: "total_outstanding", value: 1100, total_of: "outstanding_total" },
			{ key: "last_payment_amount", value: 400 },
		]
		expect(getSummaryTiles(summary, { outstanding_total: 600 }).map((tile) => tile.value)).toEqual([600, 400])
		expect(getSummaryTiles(summary, {}).map((tile) => tile.value)).toEqual([0, 400])
		expect(getSummaryTiles(undefined, {})).toEqual([])
	})
})

describe("getGeneratedText", () => {
	it("reads the result's age in whole units, from just now to days", () => {
		const at = "2026-10-15 10:00:00"
		const start = new Date(2026, 9, 15, 10).getTime()
		const after = (seconds) => getGeneratedText(at, start + seconds * 1000)
		expect([after(-5), after(30), after(60), after(5 * 60 + 59), after(2 * 3600), after(26 * 3600), after(3 * 86_400)]).toEqual([
			"Generated just now",
			"Generated just now",
			"Generated 1 minute ago",
			"Generated 5 minutes ago",
			"Generated 2 hours ago",
			"Generated 1 day ago",
			"Generated 3 days ago",
		])
	})
})
