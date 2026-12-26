import { describe, expect, it } from "vitest"
import { getSummaryExport } from "./summary-export"

const grid = {
	size_types: { Kids: [{ slot: "size1", label: "S" }, { slot: "size2", label: "M" }], Adults: [{ slot: "size1", label: "L" }] },
	groups: [
		{ key: "a", product_name: "Tee", size_type: "Kids", qty: { S: 2, M: 1 }, total: 3 },
		{ key: "b", product_name: "Shirt", size_type: "Adults", qty: { L: 4 }, total: 4 },
		{ key: "c", product_name: "Cap", size_type: null, qty: { Quantity: 5 }, total: 5 },
	],
}

describe("packing slip summary export", () => {
	it("exports individual quantity keys in legacy order", () => {
		const { columns, rows } = getSummaryExport(grid)
		expect(columns.map((column) => column.label).slice(0, 3)).toEqual(["Item", "S", "M"])
		expect(columns.at(-2).label).toBe("Quantity")
		expect(rows[0].slice(0, 3)).toEqual(["Tee", 2, 1])
		expect(rows[1]).toEqual(["Shirt", null, null, 4, null, 4])
		expect(rows[2].slice(-2)).toEqual([5, 5])
	})
})
