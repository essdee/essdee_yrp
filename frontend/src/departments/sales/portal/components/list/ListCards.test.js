// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import ListCards from "./ListCards.vue"

const columns = [{ fieldname: "name", label: "Order", mobile: "title" }]
const rows = (count) => Array.from({ length: count }, (_, index) => ({ name: `ORD-${index}` }))
let app = null

async function mountCards(props) {
	const root = document.createElement("div")
	app = createApp({ render: () => h("div", { style: "overflow:auto;height:440px" }, [h(ListCards, { columns, ...props })]) })
	app.mount(root)
	for (let step = 0; step < 5; step += 1) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
	return root
}

describe("list cards", () => {
	beforeEach(() => {
		vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
		vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(440)
	})
	afterEach(() => {
		app?.unmount()
		vi.unstubAllGlobals()
		vi.restoreAllMocks()
	})

	it("renders only the cards in view of a long list, padded to its full height", async () => {
		const root = await mountCards({ rows: rows(616) })
		const cards = root.querySelectorAll("li[data-list-card]")
		expect(cards.length).toBeGreaterThan(0)
		expect(cards.length).toBeLessThan(30)
		expect(cards[0].textContent).toContain("ORD-0")
		expect(Number.parseInt(root.querySelector("ul").style.paddingBottom)).toBeGreaterThan(0)
	})

	it("renders every card of a short list", async () => {
		const root = await mountCards({ rows: rows(40) })
		expect(root.querySelectorAll("li[data-list-card]").length).toBe(40)
	})

	it("opens the clicked card's row", async () => {
		const opened = vi.fn()
		const root = document.createElement("div")
		app = createApp({ render: () => h(ListCards, { columns, rows: rows(3), onOpen: opened }) })
		app.mount(root)
		await nextTick()
		root.querySelectorAll("li[data-list-card]")[1].click()
		expect(opened).toHaveBeenCalledWith({ name: "ORD-1" })
	})

	it("shows four fields on a field card unless the list asks for more", async () => {
		const many = ["a", "b", "c", "d", "e"].map((fieldname) => ({ fieldname, label: fieldname.toUpperCase(), type: "data" }))
		const row = { name: "PA-1", a: "1", b: "2", c: "3", d: "4", e: "5" }
		const labels = (root) => [...root.querySelectorAll("dt")].map((cell) => cell.textContent)
		expect(labels(await mountCards({ rows: [row], columns: many, fields: true }))).toEqual(["A", "B", "C", "D"])
		app.unmount()
		expect(labels(await mountCards({ rows: [row], columns: many, fields: 5 }))).toEqual(["A", "B", "C", "D", "E"])
	})
})
