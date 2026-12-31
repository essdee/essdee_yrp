import { describe, expect, it } from "vitest"
import { gridFixture } from "./fixture"
import {
	getFallbackTables,
	getHeaderColumns,
	getGrandTotal,
	getGridRows,
	getSetValues,
	getSizeColumns,
	getSlotLabel,
	getSlotValue,
	getUomLabel,
	sortRows,
	splitByUom,
} from "./grid"

const { size_types: sizeTypes, groups } = gridFixture
const rows = getGridRows(groups, "original")
const byProduct = Object.fromEntries(rows.map((row) => [row.group.product, row]))

describe("item size grid model", () => {
	it("puts each row's quantity under its own type's slot", () => {
		expect(getSlotValue(byProduct["AISHWARYA PLAIN"], sizeTypes, 0)).toBe(2)
		expect(getSlotValue(byProduct["Aarav T-Shirt"], sizeTypes, 0)).toBe(null)
		expect(getSlotValue(byProduct["Aarav T-Shirt"], sizeTypes, 6)).toBe(2)
		expect(getSlotValue(byProduct["Aarav T-Shirt"], sizeTypes, 3)).toBe(4)
		expect(getSlotValue(byProduct["4Way Leggings"], sizeTypes, 1)).toBe(null)
	})

	it("stacks one line per size type of the table, by type name", () => {
		const columns = getSizeColumns(sizeTypes, rows.map((row) => row.group.size_type))
		expect(columns).toHaveLength(10)
		expect(columns[0]).toEqual({ slot: "size1", index: 0, lines: ["45 cm", "75 cm", "Free Size"] })
		expect(columns[6].lines).toEqual(["75 cm", "105 cm", ""])
		expect(getSizeColumns(sizeTypes, ["Free Size"]).map((column) => column.lines)).toEqual([["Free Size"], ...Array.from({ length: 9 }, () => [""])])
	})

	it("reads pending and cancelled as the server sums them and drops empty groups", () => {
		expect(getSetValues(groups[0], "pending")).toEqual({ "80 cm": 2, "110 cm": 1 })
		expect(getGridRows(groups, "pending").map((row) => row.total)).toEqual([3, 6, 5])
		expect(getGridRows(groups, "cancelled").map((row) => row.group.product)).toEqual(["AISHWARYA PLAIN"])
		expect(getGridRows([{ ...groups[0], pending: {} }], "pending")).toEqual([])
	})

	it("totals rows and sorts by the quantity column", () => {
		expect(rows.map((row) => row.total)).toEqual([6, 6, 5])
		expect(getGrandTotal(rows)).toBe(17)
		expect(sortRows(rows, "asc")[0].group.product).toBe("4Way Leggings")
		expect(sortRows(rows, null)).toBe(rows)
	})

	it("labels the order UOM and splits sections by UOM", () => {
		expect(getUomLabel(groups)).toBe("Boxes")
		const mixed = [...groups, { ...groups[0], key: "p", uom: "Piece" }]
		expect(getUomLabel(mixed)).toBe("Mixed")
		expect(getUomLabel([{ uom: "Piece" }])).toBe("Pieces")
		expect(splitByUom(mixed).map((section) => [section.label, section.groups.length])).toEqual([["Boxes", 3], ["Pieces", 1]])
	})

	it("gives items without a size type their own table per attribute set", () => {
		const plain = { key: "x", product_name: "Plain", size_type: null, uom: "Piece", attributes: { Colour: "Red" }, qty: { Quantity: 7 } }
		const tables = getFallbackTables(getGridRows([...groups, plain], "original"))
		expect(tables).toHaveLength(1)
		expect(tables[0].attributes).toEqual(["Colour"])
		expect(tables[0].rows[0].total).toBe(7)
	})
})

describe("Fusion matrix parity regressions", () => {
 it("keeps named sparse slots and adds no line for hidden or unused types", () => {
  const types = {
   Sparse: [{ slot: "size3", label: "L", source: "SD YRP FG Item Size Type" }, { slot: "size1", label: "S" }],
   Other: [{ slot: "size1", label: "S", source: "SD YRP FG Item Size Type" }],
   Hidden: [{ slot: "size2", label: "H", source: "SD YRP FG Item Size Type", show: false }],
  }
  const columns = getSizeColumns(types, ["Sparse", "Hidden", "Sparse"])
  expect(columns.map((column) => column.lines).slice(0, 3)).toEqual([["S"], [""], ["L"]])
  expect(getSlotLabel(types, "Hidden", "size2")).toBe("H")
  const row = { group: { size_type: "Sparse" }, values: { S: 2, L: -2 } }
  expect(getSlotValue(row, types, 2)).toBe(-2)
  expect(getSlotValue(row, types, 1)).toBeNull()
 })
 it("shows equal header lines of two types once", () => {
  const types = { A: [{ slot: "size1", label: "S" }], B: [{ slot: "size1", label: "S" }], C: [{ slot: "size2", label: "M" }] }
  expect(getSizeColumns(types, ["B", "A", "C"]).slice(0, 2).map((column) => column.lines)).toEqual([["S", ""], ["", "M"]])
 })
 it("keeps signed and zero original rows and normalizes piece aliases after Boxes", () => {
  const groups = [{ qty: { S: 2, L: -2 }, uom: "Nos" }, { qty: { S: 0 }, uom: "Box" }, { qty: { S: -3 }, uom: "pieces" }]
  expect(getGridRows(groups, "original")).toHaveLength(3)
  expect(splitByUom(groups).map((section) => [section.uom, section.groups.length])).toEqual([["Box", 1], ["Piece", 2]])
 })
 it("groups non-size primary matrices by their complete value set", () => {
  const group = { size_type: null, primary_attribute: "Colour", primary_attribute_values: ["Red", "Blue"], attributes: { Pack: "Single" }, qty: { Red: 2, Blue: 3 } }
  const [table] = getFallbackTables(getGridRows([group], "original"))
  expect(table.values).toEqual(["Red", "Blue"])
  expect(table.attributes).toEqual(["Pack"])
  expect(table.rows[0].total).toBe(5)
 })
})

describe("getHeaderColumns", () => {
	const types = {
		T1: [{ slot: "size1", label: "S" }, { slot: "size2", label: "M" }],
		T2: [{ slot: "size1", label: "75" }, { slot: "size2", label: "80" }, { slot: "size3", label: "85" }],
		Hidden: [{ slot: "size4", label: "Free", show: false }],
	}

	it("stacks every shown size type, as Fusion, and drops slots no type labels", () => {
		expect(getHeaderColumns(types, Object.keys(types), ["T1"]).map((column) => column.lines)).toEqual([["S", "75"], ["M", "80"], ["", "85"]])
	})

	it("keeps the slot of a hidden size type that a row uses", () => {
		const { T1, Hidden } = types
		expect(getHeaderColumns({ T1, Hidden }, ["T1", "Hidden"], ["Hidden"]).map((column) => [column.slot, column.lines])).toEqual([["size1", ["S"]], ["size2", ["M"]], ["size4", [""]]])
	})
})
