import { describe, expect, it } from "vitest"
import { createSSRApp } from "vue"
import { renderToString } from "vue/server-renderer"
import ItemSizeGrid from "./ItemSizeGrid.vue"
import { getQuantityTables } from "./quantity-sets"
import { ORDER_QUANTITY_SETS } from "../retail/fields"

const sets = [{ key: "qty", label: "Order Qty" }, { key: "dealer_stock", label: "Dealer Stock", hideEmpty: true }, { key: "summarized_quantity", label: "Summarized", hideEmpty: true }]
const grid = { size_types: {}, groups: [
	{ key: "a", product_name: "Mixed sizes", size_type: "Adult", primary_attribute_values: ["S", "L"], qty: { S: 4, L: 2 }, dealer_stock: { S: 1 }, summarized_quantity: { S: 2, L: 1 } },
	{ key: "b", product_name: "Other type", size_type: "Kids", primary_attribute_values: ["22", "24"], qty: { 22: 3 }, dealer_stock: { 22: 0 }, summarized_quantity: {} },
] }

describe("retail quantity rows in the shared matrix", () => {
	it("hides empty dealer stock and labels positive dealer quantities like Fusion", () => {
		const groups = grid.groups.map((group, index) => ({ ...group, dealer_qty: index ? { 22: 0 } : { S: 1 } }))
		const tables = getQuantityTables({ ...grid, groups }, ORDER_QUANTITY_SETS)
		expect(tables[0].items[0].rows.map((row) => row.label)).toEqual(["Order Qty", "Dealer Stock", "Summarized"])
		expect(tables[1].items[0].rows.map((row) => row.label)).toEqual(["Order Qty"])
	})
	it("keeps types, quantity labels, totals and configured primary value order", () => {
		const tables = getQuantityTables(grid, sets)
		expect(tables.map((table) => table.headers)).toEqual([["S", "L"], ["22", "24"]])
		expect(tables[0].items[0].rows.map((row) => [row.label, row.total])).toEqual([["Order Qty", 6], ["Dealer Stock", 1], ["Summarized", 3]])
		expect(tables[1].items[0].rows).toHaveLength(1)
	})
	it("does not add master size slots absent from the document", () => {
		const sized = { ...grid, size_types: { Adult: [{ slot: "size2", label: "L" }, { slot: "size1", label: "S" }, { slot: "size3", label: "XL" }] } }
		expect(getQuantityTables(sized, sets)[0].headers).toEqual(["S", "L"])
	})
	it("renders rowspans and separate tables without duplicating the item label", async () => {
		const html = await renderToString(createSSRApp(ItemSizeGrid, { grid, quantitySets: sets }))
		expect(html.match(/data-quantity-table/g)).toHaveLength(2)
		expect(html.match(/data-quantity-row/g)).toHaveLength(4)
		expect(html.match(/rowspan="3"/g)).toHaveLength(2)
		expect(html.match(/Mixed sizes/g)).toHaveLength(1)
		expect(html).toContain("Dealer Stock")
		expect(html).toContain("Summarized")
	})
})
