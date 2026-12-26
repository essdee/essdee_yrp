import { describe, expect, it } from "vitest"
import { toFrappeFilters, validateFilters } from "@/components/list/filters"
import { packingSlipsList } from "./packing-slips"

describe("Packing slip creation dates match Fusion", () => {
	it("keeps Fusion’s fixed creation order without offering sortable headers", () => {
		expect(packingSlipsList.columns.some((column) => column.sortable)).toBe(false)
		expect(packingSlipsList.sort).toEqual({ fieldname: "creation", order: "desc" })
	})

	it.each([
		["2026-10-01", "2026-10-15"],
		["2024-04-01", "2024-04-30"],
		["2026-10-15", "2026-10-15"],
		["2026-10-15", "2026-10-01"],
	])("preserves both midnight bounds for %s through %s", (from, to) => {
		expect(toFrappeFilters(packingSlipsList, { creation: [from, to] })).toEqual([
			["creation", ">=", from], ["creation", "<=", to],
		])
		expect(validateFilters(packingSlipsList.filters, { creation: [from, to] })).toBe("")
	})

	it("supports an individual bound and clearing the dates", () => {
		expect(toFrappeFilters(packingSlipsList, { creation: ["2026-10-15", ""] })).toEqual([["creation", ">=", "2026-10-15"]])
		expect(toFrappeFilters(packingSlipsList, { creation: ["", "2026-10-15"] })).toEqual([["creation", "<=", "2026-10-15"]])
		expect(toFrappeFilters(packingSlipsList, { creation: ["", ""] })).toEqual([])
	})
})
