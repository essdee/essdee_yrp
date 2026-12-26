import { describe, expect, it } from "vitest"
import { createSSRApp } from "vue"
import { renderToString } from "vue/server-renderer"
import ItemSizeGrid from "./ItemSizeGrid.vue"
import ItemSizeGridSection from "./ItemSizeGridSection.vue"
import { gridFixture } from "./fixture"

const render = (component, props) => renderToString(createSSRApp(component, props))
const cells = (html) => [...html.matchAll(/<tr[^>]*data-grid-row[^>]*>([\s\S]*?)<\/tr>/g)].map((match) =>
	[...match[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => cell[1].replace(/<[^>]+>/g, "").trim()),
)

describe("ItemSizeGrid", () => {
	it("paints selected frozen cells with a solid theme surface", async () => {
		const html = await render(ItemSizeGrid, { grid: gridFixture, clickable: true, selectedKey: gridFixture.groups[0].key })
		expect(html.match(/<tr[^>]*aria-pressed="true"[^>]*>/)[0]).not.toContain("hover:")
		const selected = html.match(/<tr[^>]*aria-pressed="true"[^>]*>([\s\S]*?)<\/tr>/)[1]
		const rowCells = [...selected.matchAll(/<td[^>]*class="([^"]*)"/g)]
		expect(rowCells.length).toBeGreaterThan(2)
		for (const [, classes] of rowCells) {
			expect(classes).toContain("bg-surface-selected")
			expect(classes).not.toContain("bg-surface-blue-1")
		}
	})

	it("renders one table with stacked slot headers and per-type cells", async () => {
		const html = await render(ItemSizeGrid, { grid: gridFixture, quantityLabel: "Total Boxes" })
		expect(html).toContain('data-slot-header="1"')
		expect(html).toMatch(/data-slot-header="7"[^>]*><span[^>]*data-size-header[^>]*><!--\[--><span class="block whitespace-nowrap">75 cm<\/span><span class="block whitespace-nowrap">105 cm<\/span><span class="block whitespace-nowrap">\u00a0<\/span>/)
		const [plain, aarav, leggings] = cells(html)
		expect(plain.slice(0, 2)).toEqual(["1", "AISHWARYA PLAIN"])
		expect(plain.slice(2, 4)).toEqual(["2", "3"])
		expect(aarav[2 + 0]).toBe("--")
		expect(aarav[2 + 3]).toBe("4")
		expect(aarav[2 + 6]).toBe("2")
		expect(leggings[2]).toBe("5")
		expect(plain.at(-1)).toBe("6")
		expect(html).not.toContain(">Total<")
	})

	it("bounds every table's height to keep its sticky header in view when the grid scrolls itself", async () => {
		const plain = { key: "plain", product: "Plain", product_name: "Plain", size_type: "", attributes: {}, qty: { Quantity: 2 }, total: 2 }
		const grid = { ...gridFixture, groups: [...gridFixture.groups, plain] }
		const boxes = (html) => [...html.matchAll(/<div[^>]*class="([^"]*isolate overflow-x-auto[^"]*)"/g)].map((match) => match[1].includes("max-h-"))
		expect(boxes(await render(ItemSizeGrid, { grid, documentScroll: false }))).toEqual([true, true])
		expect(boxes(await render(ItemSizeGrid, { grid }))).toEqual([false, false])
	})

	it("adds the Total column when asked", async () => {
		const html = await render(ItemSizeGrid, { grid: gridFixture, showTotal: true })
		expect(html).toContain(">Total<")
	})
})

describe("ItemSizeGridSection", () => {
	it("shows the pending grand total", async () => {
		const html = await render(ItemSizeGridSection, { title: "Pending Item Details", grid: gridFixture, set: "pending" })
		expect(html).toContain("Total Boxes: 14")
	})

	it("shows No items when nothing is left", async () => {
		const html = await render(ItemSizeGridSection, { title: "Pending", grid: { size_types: {}, groups: [] }, set: "pending" })
		expect(html).toContain("No items")
	})

	it("splits Boxes and Pieces into tinted sections", async () => {
		const groups = [...gridFixture.groups, { ...gridFixture.groups[1], key: "pieces", uom: "Piece" }]
		const html = await render(ItemSizeGridSection, { title: "Items", grid: { ...gridFixture, groups } })
		expect(html).toContain("Total Boxes: 17")
		expect(html).toContain("Total Pieces: 6")
		expect(html).toContain("bg-surface-orange-1")
	})

	it("drops boxes-only columns from a Pieces section and titles cells", async () => {
		const trailingColumns = [
			{ key: "multiplier", label: "Mult.", boxesOnly: true },
			{ key: "cartons", label: "Cartons", title: () => "1, 2" },
		]
		const pieces = gridFixture.groups.map((group) => ({ ...group, uom: "Piece", multiplier: 1, cartons: 2 }))
		const html = await render(ItemSizeGridSection, { grid: { ...gridFixture, groups: pieces }, trailingColumns })
		expect(html).not.toContain(">Mult.<")
		expect(html).toContain(">Cartons<")
		expect(html).toContain('title="1, 2"')
	})
})
