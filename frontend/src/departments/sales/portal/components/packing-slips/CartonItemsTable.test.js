import { describe, expect, it } from "vitest"
import { createSSRApp } from "vue"
import { renderToString } from "vue/server-renderer"
import CartonItemsTable from "./CartonItemsTable.vue"

const sizeTypes = { Unused: Array.from({ length: 10 }, (_, index) => ({ slot: `size${index + 1}`, label: `ZZ unused header ${index + 1}` })), Kids: [{ slot: "size3", label: "L" }, { slot: "size1", label: "S" }] }
const items = [
	{ key: "a", item_name: "Tee", size_type: "Kids", qty: { S: 2, L: 7 } },
	{ key: "b", item_name: "Cap", size_type: null, attributes: { Colour: "Red" }, primary_attribute_values: ["One"], qty: { default: 4 } },
]
const rows = (html) => [...html.matchAll(/<tr[^>]*data-grid-row[^>]*>([\s\S]*?)<\/tr>/g)].map((match) =>
	[...match[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)].map((cell) => cell[1].replace(/<[^>]+>/g, "").trim()),
)

describe("carton items table", () => {
	it("reads each slot by its name in the shared size grid and keeps attribute lines on one Quantity column", async () => {
		const html = await renderToString(createSSRApp(CartonItemsTable, { items, sizeTypes, actionable: true }))
		const [tee, cap] = rows(html)
		expect(tee.slice(2, 6)).toEqual(["2", "—", "7", "—"])
		expect(tee[12]).toBe("9")
		expect(html.match(/data-size-header/g)).toHaveLength(10)
		expect(html).toContain("ZZ unused header")
		expect(cap.slice(2)).toEqual(["Red", "4", "4", "Assign"])
		expect(html).toContain('draggable="true"')
	})
})
