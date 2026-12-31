import { describe, expect, it } from "vitest"
import { buildDiscountRows, getFreightError, moveDiscountRow, newDiscountRow, splitDiscounts } from "./discounts"

describe("splitDiscounts", () => {
	it("takes freight from the Freight row and keeps Freight and Scheme rows out of the table", () => {
		const rows = [
			{ discount_name: "Special Discount", per_carton: 80, source: "Freight" },
			{ discount_name: "Winter", discount_amount: 600, source: "Scheme" },
			{ discount_name: "Trade", discount_type: "Based on Percentage", discount_percentage: "2.5" },
		]
		expect(splitDiscounts(rows, 50)).toEqual({
			freightPerCarton: 80,
			rows: [{ discount_name: "Trade", discount_type: "Based on Percentage", discount_percentage: 2.5, discount_amount: 0, per_carton: 0, source: "Manual" }],
		})
	})

	it("falls back to the suggested rate and the caller's source", () => {
		const { freightPerCarton, rows } = splitDiscounts([{ discount_name: "Extra" }], 42, "Customer Default")
		expect(freightPerCarton).toBe(42)
		expect(rows[0].source).toBe("Customer Default")
	})
})

describe("buildDiscountRows", () => {
	it("puts freight first and keeps only the value each type uses", () => {
		const rows = [
			{ discount_name: " Trade ", discount_type: "Based on Percentage", discount_percentage: 2, discount_amount: 9, source: "Customer Default" },
			{ ...newDiscountRow(), discount_name: "Manual", discount_amount: "50", discount_percentage: 3 },
			newDiscountRow(),
		]
		expect(buildDiscountRows(rows, { applyFreight: true, freightPerCarton: "120" })).toEqual([
			{ discount_type: "Actual", discount_name: "Special Discount", discount_percentage: 0, discount_amount: 0, per_carton: 120, source: "Freight" },
			{ discount_name: "Trade", discount_type: "Based on Percentage", discount_percentage: 2, discount_amount: 0, per_carton: 0, source: "Customer Default" },
			{ discount_name: "Manual", discount_type: "Actual", discount_percentage: 0, discount_amount: 50, per_carton: 0, source: "Manual" },
		])
	})

	it("leaves freight out when it does not apply or is zero", () => {
		expect(buildDiscountRows([], { applyFreight: false, freightPerCarton: 10 })).toEqual([])
		expect(buildDiscountRows([], { applyFreight: true, freightPerCarton: 0 })).toEqual([])
	})
})

describe("moveDiscountRow", () => {
	it("moves within bounds only", () => {
		expect(moveDiscountRow(["a", "b", "c"], 0, 1)).toEqual(["b", "a", "c"])
		expect(moveDiscountRow(["a", "b", "c"], 2, -1)).toEqual(["a", "c", "b"])
		expect(moveDiscountRow(["a", "b"], 0, -1)).toEqual(["a", "b"])
	})
})

describe("getFreightError", () => {
	it("blocks a blank or zero freight only when the transporter requires it", () => {
		for (const freightPerCarton of ["", 0, "0", -5]) {
			expect(getFreightError({ applyFreight: true, requireFreight: true, freightPerCarton })?.[0]).toBe("Freight Required")
		}
		expect(getFreightError({ applyFreight: true, requireFreight: true, freightPerCarton: 12.5 })).toBeNull()
		expect(getFreightError({ applyFreight: true, requireFreight: false, freightPerCarton: "" })).toBeNull()
		expect(getFreightError({ applyFreight: false, requireFreight: true, freightPerCarton: 0 })).toBeNull()
	})
})
