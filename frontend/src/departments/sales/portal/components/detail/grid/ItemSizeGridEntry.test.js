import { it, expect } from "vitest"
import { createSSRApp } from "vue"
import { renderToString } from "vue/server-renderer"
import ItemSizeGrid from "./ItemSizeGrid.vue"

const grid = {
	size_types: { Tee: [{ slot: "size1", label: "S" }, { slot: "size3", label: "L" }] },
	groups: [{ key: "line", product_name: "Tee", size_type: "Tee", qty: { S: 0, L: 2 }, comment: "A long\nmultiline comment" }],
}
it("reuses named slots for editable zero quantities and leaves unavailable cells empty", async () => {
	const html = await renderToString(createSSRApp(ItemSizeGrid, { grid, editable: true, sortable: false }))
	expect(html.match(/type="number"/g)).toHaveLength(2)
	expect(html).toContain('data-field="quantity-S"')
	expect(html).toContain('value="0"')
	expect(html).toContain('data-field="quantity-L"')
	expect(html).toContain("whitespace-pre-wrap")
})
it("distinguishes a valid zero from unavailable cells on returns", async () => {
	const html = await renderToString(createSSRApp(ItemSizeGrid, { grid, showZero: true }))
	expect(html).toMatch(/>0</)
	expect(html).toContain("--")
})
