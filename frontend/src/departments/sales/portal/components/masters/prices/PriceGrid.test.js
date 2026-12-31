// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import PriceGrid from "./PriceGrid.vue"

const PRICE_INPUTS = "input:not([data-price-fill])"
let app = null
afterEach(() => app?.unmount())

const row = (template, cells, values = {}) => ({ template, item_name: template, is_free: 0, attributes: {}, price_uom: "Box", uom_conversions: { Box: 1 }, cells, ...values })
const groups = [
	{
		size_range: "R1",
		sizes: ["S", "M", "L"],
		templates: [
			row("Paid", [{ size: "S", item: "P-S", rate: 120 }, { size: "M", item: "P-M", rate: null }, { size: "L", item: null, rate: null }]),
			row("Other", [{ size: "S", item: null, rate: null }, { size: "M", item: "C-M", rate: 5 }, { size: "L", item: "C-L", rate: 6 }]),
			row("Gift", [{ size: "S", item: "G-S", rate: 0 }, { size: "M", item: "G-M", rate: 0 }, { size: "L", item: "G-L", rate: 0 }], { is_free: 1 }),
		],
	},
]

function mount(props) {
	const root = document.createElement("div")
	app = createApp({ render: () => h(PriceGrid, { groups, edits: {}, ...props }) })
	app.mount(root)
	return root
}

it("renders price inputs, a dash for a missing size, Free cells read-only", () => {
	const root = mount({ isEditable: true })
	const inputs = [...root.querySelectorAll(PRICE_INPUTS)]
	expect(inputs.map((input) => input.value)).toEqual(["120", "", "5", "6"])
	expect(inputs[1].placeholder).toBe("0")
	expect(root.querySelectorAll("[data-price-free]")).toHaveLength(3)
	expect(inputs.every((input) => !input.readOnly)).toBe(true)
})

it("emits edits by cell key and stays read-only when not editable", async () => {
	const onEdit = vi.fn()
	let root = mount({ isEditable: true, onEdit })
	const input = root.querySelector(PRICE_INPUTS)
	input.value = "130"
	input.dispatchEvent(new Event("input"))
	expect(onEdit).toHaveBeenCalledWith(JSON.stringify(["Paid", {}, "S"]), 130)
	app.unmount()
	root = mount({ isEditable: false })
	expect([...root.querySelectorAll(PRICE_INPUTS)].every((field) => field.readOnly)).toBe(true)
	expect(root.querySelector("[data-price-fill]")).toBeNull()
})

it("unpins the Item Name column", async () => {
	const root = mount({ isEditable: false })
	expect(root.querySelector("th").className).toContain("sticky")
	root.querySelector("[data-price-pin]").click()
	await nextTick()
	expect(root.querySelector("th").className).not.toContain("sticky")
})

const pieceRow = (values = {}) => ({
	template: "Vest",
	item_name: "Vest",
	is_free: 0,
	attributes: {},
	price_uom: "Piece",
	uom_conversions: { Piece: 1, Box: 5 },
	cells: [
		{ size: "S", item: "V-S", rate: 141, stock_uom: "Pieces", uom_conversions: { Piece: 1, Box: 5 } },
		{ size: "M", item: "V-M", rate: null, stock_uom: "Pieces", uom_conversions: { Piece: 1, Box: 5 }, has_extra_price: true },
	],
	...values,
})
const pieceGroups = [{ size_range: "R2", sizes: ["S", "M"], templates: [pieceRow()] }]

it("edits per piece only, with the order unit price under each cell", () => {
	let root = mount({ groups: pieceGroups, isEditable: true, displayUom: "Piece", orderUom: "Box" })
	expect([...root.querySelectorAll(PRICE_INPUTS)].map((input) => input.readOnly)).toEqual([false, false])
	const orderPrices = () => [...root.querySelectorAll("[data-price-order]")].map((span) => span.textContent)
	expect(orderPrices()).toEqual(["Box 705", ""])
	expect(root.querySelector("[data-price-extra]").textContent).toBe("2 prices")
	app.unmount()
	root = mount({ groups: pieceGroups, isEditable: true, displayUom: "Box", orderUom: "Box" })
	const inputs = [...root.querySelectorAll(PRICE_INPUTS)]
	expect(inputs.map((input) => [input.value, input.readOnly])).toEqual([["705", true], ["", true]])
	expect(orderPrices()).toEqual(["", ""])
	expect(root.querySelector("[data-price-fill]")).toBeNull()
})

it("fills a row on Enter", () => {
	const onFill = vi.fn()
	const root = mount({ groups: pieceGroups, isEditable: true, displayUom: "Piece", onFill })
	const fill = root.querySelector("[data-price-fill]")
	fill.value = "150"
	fill.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter" }))
	expect(onFill).toHaveBeenCalledWith(pieceGroups[0].templates[0], "150")
	expect(fill.value).toBe("")
})
