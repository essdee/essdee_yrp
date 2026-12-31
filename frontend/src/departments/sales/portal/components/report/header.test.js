import { describe, expect, it } from "vitest"
import { tableFeatures, useTable } from "@tanstack/vue-table"
import { getColumnDefs, getHeaderCells } from "./header"

const COLUMNS = [
	{ fieldname: "item", label: "Item" },
	{ fieldname: "size1", label: "Size 1", lines: ["75", "85"] },
	{ fieldname: "size2", label: "Size 2", lines: ["80"] },
	{ fieldname: "total", label: "Total" },
]

function cells(columns, header) {
	const table = useTable({ features: tableFeatures({}), columns: getColumnDefs(columns, header), data: [] })
	return getHeaderCells(table.getHeaderGroups(), columns.map((column) => column.fieldname))
}

describe("report header", () => {
	it("is one row of leaves without a header tree", () => {
		const result = cells(COLUMNS)
		expect(result.map((cell) => [cell.columnId, cell.row, cell.rowSpan, cell.column, cell.colSpan])).toEqual([
			["item", 1, 1, 1, 1],
			["size1", 1, 1, 2, 1],
			["size2", 1, 1, 3, 1],
			["total", 1, 1, 4, 1],
		])
		expect(result[1].meta.lines).toEqual(["75", "85"])
	})

	it("spans a group over its leaves and lets shallow leaves span both rows", () => {
		const header = [{ fieldname: "item" }, { label: "Sizes", description: "75 → 85", children: [{ fieldname: "size1" }, { fieldname: "size2" }] }, { fieldname: "total" }]
		const result = cells(COLUMNS, header)
		const placement = Object.fromEntries(result.map((cell) => [cell.meta.label, [cell.row, cell.rowSpan, cell.column, cell.colSpan]]))
		expect(placement).toEqual({
			Item: [1, 2, 1, 1],
			Sizes: [1, 1, 2, 2],
			"Size 1": [2, 1, 2, 1],
			"Size 2": [2, 1, 3, 1],
			Total: [1, 2, 4, 1],
		})
		expect(result.find((cell) => cell.meta.label === "Sizes")).toMatchObject({ isLeaf: false, meta: { description: "75 → 85" } })
	})

	it("drops groups whose columns are all hidden", () => {
		const header = [{ fieldname: "item" }, { label: "Gone", children: [{ fieldname: "missing" }] }]
		expect(getColumnDefs(COLUMNS.slice(0, 1), header).map((def) => def.id)).toEqual(["item"])
	})
})
