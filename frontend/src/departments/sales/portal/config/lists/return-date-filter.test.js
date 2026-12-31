import { describe, expect, it } from "vitest"
import { toFrappeFilters, validateFilters } from "@/components/list/filters"
import { returnGoodsList } from "./return-goods"

describe("Return creation dates match Fusion's midnight bounds", () => {
	it("does not expand a same-day upper bound to the end of the day", () => {
		expect(toFrappeFilters(returnGoodsList, { creation: ["2026-10-19", "2026-10-19"] })).toEqual([
			["creation", ">=", "2026-10-19"], ["creation", "<=", "2026-10-19"],
		])
	})
	it("supports either bound and lets the legacy reversed range return no rows", () => {
		expect(toFrappeFilters(returnGoodsList, { creation: ["", "2026-10-19"] })).toEqual([["creation", "<=", "2026-10-19"]])
		expect(toFrappeFilters(returnGoodsList, { creation: ["2026-10-19", ""] })).toEqual([["creation", ">=", "2026-10-19"]])
		expect(validateFilters(returnGoodsList.filters, { creation: ["2026-10-19", "2026-10-01"] })).toBe("")
	})
})
