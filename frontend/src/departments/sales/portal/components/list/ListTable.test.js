// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import ListTable from "./ListTable.vue"

const columns = ["a", "b", "c"].map((fieldname) => ({ fieldname, label: fieldname, width: 140 }))
let app = null

/** A 600px table whose three 140px columns the browser spread to 200px each. */
function mountTable() {
	vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockReturnValue({ width: 200 })
	const root = document.createElement("div")
	document.body.append(root)
	app = createApp({ render: () => h(ListTable, { columns, rows: [{ name: "R1" }], sort: { fieldname: "a", order: "asc" } }) })
	app.mount(root)
	return root
}

async function drag(root, fieldname, travel) {
	const handle = root.querySelector(`th[data-column="${fieldname}"] [role="separator"]`)
	handle.dispatchEvent(new MouseEvent("pointerdown", { clientX: 500, bubbles: true }))
	document.dispatchEvent(new MouseEvent("pointermove", { clientX: 500 + travel }))
	document.dispatchEvent(new MouseEvent("pointerup"))
	await nextTick()
}

const colWidths = (root) => [...root.querySelectorAll("col")].map((col) => col.style.width)

describe("list table column resize", () => {
	afterEach(() => {
		app?.unmount()
		vi.restoreAllMocks()
	})

	it("moves the dragged edge with the pointer when the table is wider than its columns", async () => {
		const root = mountTable()
		await drag(root, "b", -10)
		expect(colWidths(root)).toEqual(["200px", "190px", "200px"])
		expect(root.querySelector("table").style.width).toBe("590px")
	})

	it("widens the dragged column by the pointer travel", async () => {
		const root = mountTable()
		await drag(root, "a", 25)
		expect(colWidths(root)).toEqual(["225px", "200px", "200px"])
		expect(root.querySelector("table").style.width).toBe("625px")
	})

	it("double-click resets the column to its configured width", async () => {
		const root = mountTable()
		await drag(root, "b", -10)
		root.querySelector('th[data-column="b"] [role="separator"]').dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))
		await nextTick()
		expect(colWidths(root)).toEqual(["200px", "140px", "200px"])
	})
})

describe("list table column reorder", () => {
	afterEach(() => app?.unmount())

	it("emits the dragged and the target column on drop", async () => {
		const reorder = vi.fn()
		const root = document.createElement("div")
		app = createApp({ render: () => h(ListTable, { columns, rows: [], sort: { fieldname: "a", order: "asc" }, onReorder: reorder }) })
		app.mount(root)
		const transfer = { setData: vi.fn(), effectAllowed: "" }
		const fire = (fieldname, type) => {
			const event = new Event(type, { bubbles: true, cancelable: true })
			event.dataTransfer = transfer
			root.querySelector(`th[data-column="${fieldname}"]`).dispatchEvent(event)
			return event
		}
		fire("a", "dragstart")
		await nextTick()
		expect(fire("c", "dragover").defaultPrevented).toBe(true)
		fire("c", "drop")
		expect(reorder).toHaveBeenCalledWith("a", "c")
	})
})
