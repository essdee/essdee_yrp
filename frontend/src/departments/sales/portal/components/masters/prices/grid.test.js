import { describe, expect, it } from "vitest"
import {
	cellKey,
	displayPrice,
	fillRow,
	getCellState,
	isEditableUnit,
	stockPrice,
	getChanges,
	getDisplayUoms,
	getGridFilters,
	getPriceCells,
	priceFactor,
	roundRate,
	storedPrice,
	conversionFactors,
	clubRanges,
} from "./grid"

const paid = {
	template: "T1",
	is_free: 0,
	attributes: { Colour: "Red" },
	price_uom: "Box",
	uom_conversions: { Piece: 1, Box: 12 },
	cells: [
		{ size: "S", item: "T1-S", rate: 100 },
		{ size: "M", item: "T1-M", rate: null },
		{ size: "L", item: null, rate: null },
		{ size: "XL", item: null, rate: null },
	],
}
const free = { template: "T2", is_free: 1, attributes: {}, cells: [{ size: "S", item: "T2-S", rate: 0 }] }
const groups = [{ size_range: "R1", sizes: ["S", "M", "L", "XL"], templates: [paid, free] }]
const key = (row, index) => cellKey(row, row.cells[index])

describe("price grid", () => {
	it("rounds half up to 2 decimals", () => {
		expect([roundRate(10.005), roundRate("1.234"), roundRate(2), roundRate(4.3 * 1.05)]).toEqual([10.01, 1.23, 2, 4.52])
	})

	it("keys cells by template, attributes and size, never by variant code", () => {
		expect(key(paid, 0)).toBe(JSON.stringify(["T1", { Colour: "Red" }, "S"]))
		expect(Object.keys(getPriceCells(groups))).toEqual([key(paid, 0), key(paid, 1)])
	})

	it("shows edits over saved rates", () => {
		expect(displayPrice(paid, paid.cells[0], {})).toBe(100)
		expect(displayPrice(paid, paid.cells[1], {})).toBe("")
		expect(displayPrice(paid, paid.cells[0], { [key(paid, 0)]: 120 })).toBe(120)
		expect(displayPrice(paid, paid.cells[0], { [key(paid, 0)]: "" })).toBe("")
	})

	it("sends only real changes, by template and size", () => {
		const cells = getPriceCells(groups)
		const edits = { [key(paid, 0)]: "100", [key(paid, 1)]: "55.555", [key(free, 0)]: "5" }
		expect(getChanges(edits, cells)).toEqual([{ item_code: "T1-M", uom: undefined, rate: 55.56, old_rate: null }])
		expect(getChanges({ [key(paid, 0)]: 120 }, cells)).toEqual([{ item_code: "T1-S", uom: undefined, rate: 120, old_rate: 100 }])
	})

	it("flags zero and changed cells", () => {
		expect(getCellState(paid, paid.cells[0], { [key(paid, 0)]: 0 })).toBe("invalid")
		expect(getCellState(paid, paid.cells[0], { [key(paid, 0)]: 101 })).toBe("changed")
		expect(getCellState(paid, paid.cells[0], { [key(paid, 0)]: 100 })).toBe("")
		expect(getCellState(paid, paid.cells[1], {})).toBe("")
	})

	it("builds server filters from the item and the column filters", () => {
		expect(getGridFilters("", {})).toEqual([])
		expect(getGridFilters("T1", { item_group: "Vests", size_range: "S - XL", is_free: "Paid", unpriced: "1" })).toEqual([
			["name", "=", "T1"],
			["item_group", "=", "Vests"],
			["size_range", "=", "S - XL"],
			["is_free", "=", 0],
			["unpriced", "=", 1],
		])
		expect(getGridFilters("", { size_type: "Kids", categories: { Fit: ["Slim"], Sleeve: [] } })).toEqual([
			["size_type", "=", "Kids"],
			["categories", "=", { Fit: ["Slim"] }],
		])
		expect(getGridFilters("", { categories: "" })).toEqual([])
	})
})

describe("display UOM prices", () => {
	it("offers the selected item's units only", () => {
		expect(getDisplayUoms(groups, "Box")).toEqual(["Box", "Piece"])
		expect(getDisplayUoms([{ templates: [paid] }], "Box")).toEqual(["Box", "Piece"])
	})

	it("converts box prices to pieces and edits back to the storage unit", () => {
		expect(displayPrice(paid, paid.cells[0], {}, "Piece")).toBe(8.33)
		expect(storedPrice(10, paid, "Piece")).toBe(120)
	})

	it("never substitutes a one-to-one conversion for a missing unit", () => {
		expect(priceFactor(paid, "Pallet")).toBeNull()
		expect(displayPrice(paid, paid.cells[0], {}, "Pallet")).toBe("")
		expect(displayPrice(paid, paid.cells[1], {}, "Piece")).toBe("")
	})
})


describe("stock UOM contract", () => {
	const row = { template: "T", price_uom: "Piece", uom_conversions: { Piece: 1, Box: 5, Unit: 10, Carton: 100 } }
	const cell = { item: "T-S", size: "S", rate: 120, stock_uom: "Pieces", price_uom: "Box", uom_conversions: { Piece: 1, Box: 6 } }
	it("uses variant factors with template fallback", () => {
		expect(conversionFactors(row.uom_conversions, cell.uom_conversions)).toEqual({ Piece: 1, Box: 6, Unit: 10, Carton: 100 })
		expect(displayPrice(row, cell, {}, "Piece")).toBe(20)
		expect(displayPrice(row, cell, {}, "Unit")).toBe(200)
		expect(displayPrice(row, cell, {}, "Carton")).toBe(2000)
		expect(storedPrice(180, row, "Box", cell)).toBe(30)
	})
	it("sends the actual item and stock UOM", () => {
		const groups = [{ templates: [{ ...row, cells: [cell] }] }]
		expect(getChanges({ [cellKey(row, cell)]: 30 }, getPriceCells(groups))).toEqual([{ item_code: "T-S", uom: "Pieces", rate: 30, old_rate: 20 }])
	})
	it("clubs consecutive prices and breaks at missing or different prices", () => {
		expect(clubRanges([{ size: "75", rate: 120 }, { size: "80", rate: 120 }, { size: "90", rate: 120 }, { size: "95", rate: null }, { size: "100", rate: 120 }])).toEqual([
			{ start: "75", end: "90", rate: 120 }, { start: "95", end: "95", rate: null }, { start: "100", end: "100", rate: 120 },
		])
	})
})

it.each(["Nos", "Pcs", "PIECES", "piece", " Pieces "])("displays, edits and saves stock alias %s", (stock) => {
 const cell = { item: "T1-S", size: "S", stock_uom: stock, price_uom: "Boxes", rate: 120, uom_conversions: { Piece: 1, Box: 6 } }
 const row = { ...paid, cells: [cell] }
 expect(displayPrice(row, cell, {}, "bOx")).toBe(120)
 expect(stockPrice(row, cell)).toBe(20)
 const value = storedPrice(150, row, "boxes", cell)
 expect(value).toBe(25)
 const edits = { [cellKey(row, cell)]: value }
 expect(displayPrice(row, cell, edits, "BOXES")).toBe(150)
 expect(getChanges(edits, getPriceCells([{ templates: [row] }]))).toEqual([{ item_code: cell.item, uom: stock, rate: 25, old_rate: 20 }])
})


it("normalizes template and variant aliases before applying variant precedence", () => {
 expect(conversionFactors({ Box: 5, Boxes: 5 }, { Box: 6 })).toEqual({ Box: 6 })
})

describe("per-piece entry", () => {
	const row = { template: "T", is_free: 0, attributes: {}, price_uom: "Piece", uom_conversions: { Piece: 1, Box: 5 } }
	const cells = [
		{ size: "S", item: "T-S", rate: 100, stock_uom: "Pieces", price_uom: "Box" },
		{ size: "M", item: "T-M", rate: null, stock_uom: "Pieces" },
		{ size: "L", item: null, rate: null, stock_uom: "Pieces" },
	]
	const piece = { ...row, cells }

	it("edits only in the stock unit", () => {
		expect(isEditableUnit(piece, cells[0], "Piece")).toBe(true)
		expect(isEditableUnit(piece, cells[0], "")).toBe(true)
		expect(isEditableUnit(piece, cells[0], "Box")).toBe(false)
		expect(isEditableUnit(piece, cells[2], "Piece")).toBe(false)
		expect(isEditableUnit({ ...piece, is_free: 1 }, cells[0], "Piece")).toBe(false)
	})

	it("fills every editable cell of a row with one per-piece price", () => {
		const edits = { other: 3 }
		expect(fillRow(edits, piece, "24.555", "Piece")).toEqual({ other: 3, [cellKey(piece, cells[0])]: 24.56, [cellKey(piece, cells[1])]: 24.56 })
		expect(fillRow(edits, piece, "24", "Box")).toEqual(edits)
		expect(fillRow(edits, piece, "", "Piece")).toBe(edits)
		expect(fillRow(edits, piece, "abc", "Piece")).toBe(edits)
	})

	it("shows the order unit price of a per-piece edit", () => {
		const edits = fillRow({}, piece, 141, "Piece")
		expect(displayPrice(piece, cells[0], edits, "Box")).toBe(705)
		expect(displayPrice(piece, cells[0], {}, "Box")).toBe(100)
	})
})
