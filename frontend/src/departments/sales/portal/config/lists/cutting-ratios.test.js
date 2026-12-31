import { describe, expect, it } from "vitest"
import { cuttingRatiosList } from "./cutting-ratios"
import { toFrappeFilters, validateFilters } from "@/components/list/filters"

describe("Fusion cutting ratio list status", () => {
	it.each([0, 1])("shows Draft for saved final flag %i without changing the record", (is_final_ratio) => {
		const record = { name: "CRC-00134", is_final_ratio }
		const column = cuttingRatiosList.columns.find(({ fieldname }) => fieldname === "is_final_ratio")
		expect(column.labels[record.is_final_ratio]).toBe("Draft")
		expect(column.colors[record.is_final_ratio]).toBe("gray")
		expect(record.is_final_ratio).toBe(is_final_ratio)
	})

	it.each(["Sales", "Order", "Order Received"])("uses the legacy substring match for %s", (basis) => {
		expect(toFrappeFilters(cuttingRatiosList, { calculation_based_on: basis }))
			.toEqual([["calculation_based_on", "like", `%${basis}%`]])
	})

	it.each([
		["2026-10-20", "2026-10-20"],
		["2026-10-21", "2026-10-19"],
		["2025-01-01", "2026-02-10"],
	])("keeps midnight bounds %s to %s without rejecting reversed dates", (from, to) => {
		const values = { creation: [from, to] }
		expect(validateFilters(cuttingRatiosList.filters, values)).toBe("")
		expect(toFrappeFilters(cuttingRatiosList, values))
			.toEqual([["creation", ">=", from], ["creation", "<=", to]])
	})
})
