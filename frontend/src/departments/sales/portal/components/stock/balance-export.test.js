import { expect, it } from "vitest"
import { balanceExport } from "./balance-export"

it("retains configured placeholder slots and zero stock for available sizes", () => {
	const table = balanceExport([
		{ product_name: "Flame", size_type: "Kids", primary_attribute_values: ["40 cm", "45 cm"], qty: { "40 cm": 2 }, total: 2 },
	], { Kids: [{ slot: "size1", label: "40 cm" }, { slot: "size2", label: "45 cm" }, { slot: "size3", label: null }] })
	expect(table.columns.map((column) => column.label)).toEqual(["S.No", "Item Name", "Type", "40 cm", "45 cm", ...Array(8).fill("--"), "Total Boxes"])
	expect(table.rows).toEqual([[1, "Flame", "Stock", 2, 0, ...Array(8).fill(null), 2]])
})

it("exports stock in legacy size columns with numeric nonzero, zero and missing cells", () => {
	const sizeTypes = { Kids: [{ slot: "size1", label: "45 cm" }, { slot: "size2", label: "50 cm" }, { slot: "size3", label: "55 cm" }] }
	const table = balanceExport([{ product_name: "Maze", size_type: "Kids", qty: { "45 cm": 417, "50 cm": 0 }, total: 417 }], sizeTypes)
	expect(table.columns.map((column) => column.label)).toEqual(["S.No", "Item Name", "Type", "45 cm", "50 cm", "55 cm", ...Array(7).fill("--"), "Total Boxes"])
	expect(table.rows).toEqual([[1, "Maze", "Stock", 417, 0, ...Array(8).fill(null), 417]])
})

it("keeps the first-occurrence size type order and separates unsized attribute layouts", () => {
	const table = balanceExport([
		{ product_name: "A", size_type: "Z", qty: { XS: 2 }, total: 2 },
		{ product_name: "B", size_type: "A", qty: { "45 cm": 3 }, total: 3 },
		{ product_name: "Gift", attributes: { Colour: "Blue", Stage: "Finished" }, qty: { Quantity: 4 }, total: 4 },
	], { Z: [{ slot: "size1", label: "XS" }], A: [{ slot: "size1", label: "45 cm" }] })
	expect(table.columns[3].label).toBe("XS\n45 cm")
	expect(table.rows.slice(-3)).toEqual([Array(14).fill(null), ["S.No", "Item Name", "Colour", "Type", "Quantity", "Total Boxes", ...Array(8).fill(null)], [1, "Gift", "Blue", "Stock", 4, 4, ...Array(8).fill(null)]])
})
