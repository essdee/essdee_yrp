import { describe, expect, it } from "vitest"
import { getExportTable, getMovementKinds, getReportFilters, getVisibleGroups, searchMovements, toServerFilters } from "./report"

const groups = [
	{ product: "A", product_name: "Alpha Vest", total: 2, qty: { S: 2 }, attributes: { Colour: "Red" }, categories: { Brand: "Essdee" } },
	{ product: "B", product_name: "Beta Brief", total: 9, qty: { S: 4, M: 5 }, attributes: {}, categories: { Brand: "Bodycare" } },
	{ product: "C", product_name: "Gamma Trunk", total: -1, qty: { S: -1 }, attributes: {}, categories: {} },
]

describe("Stock report", () => {
	it("keeps Item Columns and Remove zero to Item Stock and preselects the default warehouses in every mode", () => {
		const warehouses = [{ name: "Main", is_default: 1 }, { name: "Spare", is_default: 0 }]
		const stock = getReportFilters("stock", warehouses, ["Brand"])
		expect(stock.map((filter) => filter.fieldname)).toEqual(["warehouses", "item_columns", "categories", "tags", "remove_zero"])

		expect(stock[0].default()).toEqual(["Main"])
		expect(getReportFilters("stock", warehouses, [], false).map((filter) => filter.fieldname)).not.toContain("warehouses")

		const inward = getReportFilters("inward", warehouses, ["Brand"])
		expect(inward.map((filter) => filter.fieldname)).toEqual(["warehouses", "dates", "categories", "tags"])
		expect(inward[0].default()).toEqual(["Main"])
		const [from, to] = inward[1].default()
		expect(new Date(to) - new Date(from)).toBeGreaterThan(360 * 864e5)
		expect(toServerFilters({ warehouses: ["Main"], dates: [from, to] })).toEqual({ warehouses: ["Main"], categories: {}, tags: [], from_date: from, to_date: to })
		expect(toServerFilters({ tags: ["Winter", "Summer"] }).tags).toEqual(["Winter", "Summer"])
	})

	it("drops rows without positive total stock, sorts by stock and searches categories", () => {
		expect(getVisibleGroups(groups, "stock", { remove_zero: true }, "").map((group) => group.product)).toEqual(["B", "A"])
		expect(getVisibleGroups(groups, "stock", {}, "essdee").map((group) => group.product)).toEqual(["A"])
		expect(getVisibleGroups(groups, "inward", { remove_zero: true }, "").map((group) => group.product)).toEqual(["A", "B", "C"])
	})

	it("exports Fusion's columns with the chosen item columns", () => {
		const table = getExportTable(groups.slice(0, 2), ["Brand"])
		expect(table.columns.map((column) => column.label)).toEqual(["S.No", "Item", "Brand", "Attributes", "Quantities", "Total Boxes"])
		expect(table.rows[0]).toEqual({ item: "Alpha Vest", "category:Brand": "Essdee", attributes: "Colour: Red", quantities: "S: 2", total: 2 })
	})

	it("opens Fusion's movement tabs per report and searches the entry columns", () => {
		expect(getMovementKinds("stock").map((kind) => kind.key)).toEqual(["inward", "outward"])
		expect(getMovementKinds("inward").map((kind) => kind.key)).toEqual(["inward", "outward"])
		expect(getMovementKinds("outward")).toEqual([{ key: "consume", label: "Outward Stock" }])
		const lines = [{ entry: "FG-1", supplier: "Maker" }, { entry: "FG-2", supplier: "Other" }]
		const columns = [{ fieldname: "supplier" }]
		expect(searchMovements(lines, columns, "make").map((line) => line.entry)).toEqual(["FG-1"])
		expect(searchMovements(lines, columns, " ")).toBe(lines)
	})
})
