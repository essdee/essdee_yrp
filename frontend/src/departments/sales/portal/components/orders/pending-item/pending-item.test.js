import { describe, expect, it } from "vitest"
import { getAvailableStock, getCloseLines, getPicklistLines, getSizeColumns, getStockRow, getTotalBoxes } from "./pending-item"

const rows = [
	{ order: "SO-1", so_details: "r1,r3", pick_listed: 1, size1: 2, size2: 1, multiplier: 1, total: 3 },
	{ order: "SO-2", so_details: "r2", pick_listed: 0, size1: 4, size2: null, multiplier: 3, total: 12 },
]

describe("pending item detail", () => {
	it("sends Make Picklist only the lines whose selection changed, with every row they show", () => {
		expect(getPicklistLines(rows, ["r2"])).toEqual([
			{ order: "SO-1", rows: ["r1", "r3"], is_pick_listed: 0 },
			{ order: "SO-2", rows: ["r2"], is_pick_listed: 1 },
		])
		expect(getPicklistLines(rows, ["r1,r3"])).toEqual([])
	})

	it("closes the selected lines and counts their total boxes", () => {
		expect(getCloseLines(rows)).toEqual([
			{ order: "SO-1", rows: ["r1", "r3"] },
			{ order: "SO-2", rows: ["r2"] },
		])
		expect(getTotalBoxes(rows)).toBe(15)
	})

	it("takes the size columns and the group's Stock row", () => {
		const columns = [{ fieldname: "order" }, { fieldname: "size1", lines: ["S"] }, { fieldname: "qty" }, { fieldname: "so_detail", hidden: true }]
		expect(getSizeColumns(columns).map((column) => column.fieldname)).toEqual(["size1", "qty"])
		expect(getStockRow([{ kind: "Order" }])).toBeNull()
		expect(getStockRow([{ kind: "Order" }, { kind: "Stock" }])).toEqual({ kind: "Stock" })
	})

	it("subtracts the selected boxes times multiplier from stock, per size", () => {
		const sizes = [{ fieldname: "size1" }, { fieldname: "size2" }]
		expect(getAvailableStock(sizes, { size1: 20, size2: null }, rows)).toEqual({ size1: 6, size2: -1 })
		expect(getAvailableStock(sizes, { size1: 20, size2: 5 }, [])).toEqual({ size1: 20, size2: 5 })
	})

	it("leaves out rows of another attribute value", () => {
		const stock = { size1: 10, attribute_colour: "Red" }
		const selected = [{ ...rows[0], attribute_colour: "Red" }, { ...rows[1], attribute_colour: "Blue" }]
		expect(getAvailableStock([{ fieldname: "size1" }], stock, selected)).toEqual({ size1: 8 })
	})

	it("subtracts detail rows that omit the stock row's dependent attribute", () => {
		const stock = { size1: 20, attribute_colour: "Red", attribute_stage: "Pack" }
		const selected = [{ ...rows[0], attribute_colour: "Red" }, { ...rows[1], attribute_colour: "Blue" }]
		expect(getAvailableStock([{ fieldname: "size1" }], stock, selected)).toEqual({ size1: 18 })
	})

	it("does not treat a present but empty variant attribute as an omitted attribute", () => {
		const stock = { qty: 5, attribute_colour: "Red" }
		expect(getAvailableStock([{ fieldname: "qty" }], stock, [{ qty: 2, attribute_colour: null }])).toEqual({ qty: 5 })
	})

	it("uses boxes already converted from pieces, including fractional boxes and unsized quantities", () => {
		// The endpoint converted 90 stock pieces / 12 and 18 pending pieces / 12 to boxes.
		const stock = { qty: 7.5 }
		const selected = [{ qty: 1.5, multiplier: 1 }, { qty: 2, multiplier: 4 }]
		expect(getAvailableStock([{ fieldname: "qty" }], stock, selected)).toEqual({ qty: -2 })
		expect(stock).toEqual({ qty: 7.5 })
	})
})
