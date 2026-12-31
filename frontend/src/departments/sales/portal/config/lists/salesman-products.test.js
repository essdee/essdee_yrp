import { expect, it } from "vitest"
import { salesmanProductsList } from "./salesman-products"
import { toFrappeFilters, validateFilters } from "@/components/list/filters"
import { formatCell, getIndicatorColor } from "@/components/list/format"

it("shows dispatched products as Pending while retaining the stored status filter", () => {
	const status = salesmanProductsList.columns.find((column) => column.fieldname === "status")
	expect(formatCell(status, { status: "Dispatched" })).toBe("Pending")
	expect(getIndicatorColor(status, "Dispatched")).toBe("orange")
	expect(formatCell(status, { status: "Draft" })).toBe("Draft")
	const filter = salesmanProductsList.filters.find((field) => field.fieldname === "status")
	expect(filter.options).toContain("Dispatched")
	expect(filter.options).not.toContain("Pending")
})

it("preserves reversed product date bounds and lets the server return no matches", () => {
	const values = { posting_date: ["2026-10-15", "2026-10-01"] }
	expect(validateFilters(salesmanProductsList.filters, values)).toBe("")
	expect(toFrappeFilters(salesmanProductsList, values)).toEqual([["posting_date", "between", values.posting_date]])
})
