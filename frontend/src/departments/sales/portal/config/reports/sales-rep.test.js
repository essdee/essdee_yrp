import { describe, expect, it } from "vitest"
import { clearDependents, normalizeFilters, validateFilters } from "@/components/list/filters"
import { toReportFilters } from "@/components/report/view"
import { DEFAULT_GROUPS, getItemGroups, retailAllocationReport, salesRepFilters, salesRepVisitsReport, scrub } from "./sales-rep"

const byField = (report) => Object.fromEntries(report.filters.map((filter) => [filter.fieldname, filter]))

describe("Sales Representative filters", () => {
	it("uses Fusion's date messages and clears the levels under a changed one", () => {
		const values = { dates: ["2026-09-30", "2026-09-20"], sales_partner: "P", customer: "C", retailer: "R", sales_person: "S" }
		expect(validateFilters(salesRepFilters, { dates: ["", "2026-09-30"] })).toBe("From Date is mandatory")
		expect(validateFilters(salesRepFilters, values)).toBe("From Date cannot be greater than To Date")
		expect(clearDependents(salesRepFilters, values, "sales_partner")).toEqual({ dates: values.dates, sales_partner: "P" })
		expect(clearDependents(salesRepFilters, values, "customer")).toEqual({ dates: values.dates, sales_partner: "P", customer: "C" })
	})

	it("narrows customers to the partner and retailers to the customer", () => {
		const filters = Object.fromEntries(salesRepFilters.map((filter) => [filter.fieldname, filter]))
		expect(filters.customer.linkFilters({ sales_partner: "P" })).toEqual({ default_sales_partner: "P" })
		expect(filters.retailer.linkFilters({ customer: "C" })).toEqual({ customer: "C" })
		expect(filters.retailer.linkFilters({})).toBeNull()
	})
})

describe("Visit Details", () => {
	it("sends the window, the view and the grouping as the report's filters", () => {
		const filters = salesRepVisitsReport.filters
		const values = { dates: ["2026-09-20", "2026-09-30"], group_by: DEFAULT_GROUPS, item_group_by: "item" }
		expect(toReportFilters(filters, values)).toEqual({ from_date: "2026-09-20", to_date: "2026-09-30", group_by: DEFAULT_GROUPS })
		expect(toReportFilters(filters, { ...values, itemwise: "1", item_columns: ["Item Type"] })).toEqual({
			from_date: "2026-09-20",
			to_date: "2026-09-30",
			itemwise: 1,
			item_columns: ["Item Type"],
			item_group_by: "item",
		})
	})

	it("drops an item-wise Group by level whose category column is no longer shown", () => {
		const values = { itemwise: "1", item_columns: ["Season"], item_group_by: "item,category_season" }
		expect(normalizeFilters(salesRepVisitsReport.filters, values).item_group_by).toBe("item,category_season")
		expect(normalizeFilters(salesRepVisitsReport.filters, { ...values, item_columns: [] })).toEqual({ ...values, item_columns: [], item_group_by: "item" })
	})

	it("opens the visit dialog only from List View", () => {
		expect(salesRepVisitsReport.rowClick({ group_by: "none" })).toBe(true)
		expect(salesRepVisitsReport.rowClick({ group_by: DEFAULT_GROUPS })).toBe(false)
		expect(salesRepVisitsReport.rowClick({ group_by: "none", itemwise: "1" })).toBe(false)
	})

	it("offers Item and the shown categories as item-wise groups, named as the server names them", () => {
		expect(scrub("Item Type-2")).toBe("item_type_2")
		expect(getItemGroups({ item_columns: ["Season"] }).slice(-2)).toEqual([
			{ value: "item", label: "Item" },
			{ value: "category_season", label: "Season" },
		])
		expect(byField(salesRepVisitsReport).group_by.default).toBe("sales_partner,customer,sales_person")
	})
})

describe("Retail Summary Allocation", () => {
	it("is Retail Demand's filters plus Include Drafts", () => {
		expect(retailAllocationReport.filters.map((filter) => filter.fieldname)).toEqual(["order_date", "customer", "item_code", "uom", "sales_person", "include_drafts"])
		expect(retailAllocationReport.access).toEqual({ doctype: "YRP Retail Order Summary", ptype: "report" })
	})
})
