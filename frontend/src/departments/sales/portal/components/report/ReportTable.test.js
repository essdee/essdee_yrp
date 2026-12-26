// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import ReportTable from "./ReportTable.vue"
import ReportHeader from "./ReportHeader.vue"
import { toViewColumns } from "./view"

let app

it("shows pending dispatch and reason with comments after the total, including blank details", async () => {
	const columns = toViewColumns([
		{ fieldname: "total", label: "Total Boxes", type: "float" },
		{ fieldname: "last_dispatch", label: "Last Dispatch", type: "text", empty: "-" },
		{ fieldname: "pending_reason", label: "Reason", type: "text", empty: "-", secondary_field: "pending_reason_comments" },
		{ fieldname: "pending_reason_comments", type: "text", hidden: true },
	])
	const values = [
		{ total: 5, last_dispatch: "2-08/10(PS-1)", pending_reason: "Hold By Party", pending_reason_comments: "Deliver next week" },
		{ total: 1, last_dispatch: null, pending_reason: null, pending_reason_comments: null },
	]
	const fetchRows = async () => values.map((values, position) => ({ position, row: position, values }))
	const root = await mount(ReportTable, tableProps({ columns, fetchRows }))
	expect([...root.querySelectorAll("[data-header-cell]")].map((cell) => cell.dataset.headerCell)).toEqual(["total", "last_dispatch", "pending_reason"])
	const cells = root.querySelector('[data-row="0"]').querySelectorAll('[role="cell"]')
	expect(cells[1].textContent).toBe("2-08/10(PS-1)")
	expect(cells[2].querySelector('[title]').title).toBe("Hold By Party: Deliver next week")
	expect([...cells[2].querySelectorAll("span > span")].map((span) => span.textContent)).toEqual(["Hold By Party", "Deliver next week"])
	const empty = root.querySelector('[data-row="1"]').querySelectorAll('[role="cell"]')
	expect([empty[1].textContent, empty[2].textContent]).toEqual(["-", "-"])
})

it("renders the scheduled date beneath the pending reason and comments", async () => {
	const columns = toViewColumns([
		{ fieldname: "pending_reason", label: "Reason", type: "text", empty: "-", secondary_field: "pending_reason_comments" },
		{ fieldname: "pending_reason_comments", type: "text", hidden: true },
		{ fieldname: "pending_scheduled_date", type: "date", hidden: true },
	])
	const values = [
		{ pending_reason: "Scheduled", pending_reason_comments: "Next week", pending_scheduled_date: "2026-10-26" },
		{ pending_reason: "Scheduled", pending_reason_comments: null, pending_scheduled_date: "2026-10-27" },
	]
	const fetchRows = async () => values.map((values, position) => ({ position, values }))
	const root = await mount(ReportTable, tableProps({ columns, fetchRows, variant: "report" }))
	const row = root.querySelector('[data-row="0"]')
	expect([...row.querySelectorAll("span > span")].map((span) => span.textContent)).toEqual(["Scheduled", "Next week", "26-10-2026"])
	expect(row.style.height).toBe("60px")
	expect(root.querySelector('[data-row="1"]').textContent).toBe("Scheduled27-10-2026")
	expect(root.querySelectorAll("[data-header-cell]")).toHaveLength(1)
})

const columns = [
	{ fieldname: "name", label: "Item", width: 160 },
	{ fieldname: "description", label: "Description", width: 240 },
	{ fieldname: "qty", label: "Quantity", type: "int", width: 80 },
]
async function mount(component, props) {
	const root = document.createElement("div")
	document.body.append(root)
	app = createApp({ render: () => h(component, props) })
	app.mount(root)
	await new Promise((resolve) => setTimeout(resolve))
	await nextTick()
	return root
}
const tableProps = (extra = {}) => ({
	columns, rowCount: 2, version: 1, filters: {}, clickable: true,
	fetchRows: async () => [0, 1].map((position) => ({ position, values: { name: `Item ${position}`, description: "Long description", qty: 12 }, run: { start: 0, end: 1 } })),
	...extra,
})

it("keeps a supplied zero grand total beside the empty result message", async () => {
	const root = await mount(ReportTable, tableProps({
		rowCount: 0, fetchRows: async () => [], totals: { qty: 0 },
		totalLabel: "Grand Total", emptyText: "No sales found",
	}))
	expect(root.querySelector("[data-report-empty]").textContent).toBe("No sales found")
	expect(root.querySelector("[data-report-totals]").textContent).toContain("Grand Total")
	expect(root.querySelector("[data-report-totals]").textContent).toContain("0")
})

beforeEach(() => {
	vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} })
	vi.stubGlobal("requestAnimationFrame", (fn) => fn())
})
afterEach(() => {
	app?.unmount()
	document.body.innerHTML = ""
	vi.unstubAllGlobals()
	vi.restoreAllMocks()
})

describe("report table scrolling and selection", () => {
	it("ignores a queued scroll after switching away from the report", async () => {
		const root = await mount(ReportTable, tableProps())
		const scroller = root.querySelector("[data-report-table]")
		const error = vi.spyOn(console, "error").mockImplementation(() => {})
		app.unmount()
		app = null
		scroller.dispatchEvent(new Event("scroll"))
		expect(error).not.toHaveBeenCalled()
	})

	it("keeps the frozen group above later merged cells", async () => {
		const root = await mount(ReportTable, tableProps({ isGrouped: true, spanFields: ["name", "description"] }))
		const cells = root.querySelector('[data-row="0"]').querySelectorAll('[role="cell"]')
		expect(cells[0].classList.contains("sticky")).toBe(true)
		expect(cells[0].classList.contains("relative")).toBe(false)
		expect(cells[0].classList.contains("z-[5]")).toBe(true)
		expect(cells[1].classList.contains("z-[1]")).toBe(true)
	})

	it("uses an opaque selection surface for frozen checkboxes and body cells", async () => {
		const root = await mount(ReportTable, tableProps({ selectedKeys: new Set(["Item 0"]), rowKey: (row) => row.name }))
		const cells = root.querySelector('[data-selected="true"]').querySelectorAll('[role="cell"]')
		for (const cell of cells) expect(cell.classList.contains("bg-surface-selected")).toBe(true)
	})

	it("lets a wide merged total label scroll away to expose the numeric totals", async () => {
		const root = await mount(ReportTable, tableProps({ totals: { qty: 24 } }))
		const total = root.querySelector('[data-report-totals] [role="cell"]')
		expect(total.style.gridColumn).toBe("1 / span 2")
		expect(total.classList.contains("sticky")).toBe(false)
		expect(root.querySelector('[data-report-totals]').textContent).toContain("24")
	})

	it("keeps the pinned totals row out of the data rows: no checkbox, no click, no row number", async () => {
		const open = vi.fn()
		const root = await mount(ReportTable, tableProps({ totals: { qty: 24 }, onRowClick: open, selectedKeys: new Set(), rowKey: (row) => row.name }))
		const totals = root.querySelector("[data-report-totals]")
		expect(totals.classList.contains("sticky")).toBe(true)
		expect(totals.hasAttribute("data-row")).toBe(false)
		expect(totals.querySelector("input")).toBeNull()
		expect(totals.textContent).toContain("Total")
		totals.click()
		expect(open).not.toHaveBeenCalled()
		expect(root.querySelectorAll("[data-row]")).toHaveLength(2)
	})

	it("opens a focused row with Enter or Space without hijacking a nested control", async () => {
		const open = vi.fn()
		const root = await mount(ReportTable, tableProps({ onRowClick: open, selectedKeys: new Set(), rowKey: (row) => row.name }))
		const row = root.querySelector('[data-row="0"]')
		for (const key of ["Enter", " "]) row.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true }))
		expect(open).toHaveBeenCalledTimes(2)
		row.querySelector('input').dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }))
		expect(open).toHaveBeenCalledTimes(2)
	})

	it("does not pin a header group wider than the first column", async () => {
		const root = await mount(ReportHeader, { columns, filters: {}, frozenLeft: { name: 0 }, gridTemplate: "160px 240px 80px", header: [{ label: "Details", children: [{ fieldname: "name" }, { fieldname: "description" }] }, { fieldname: "qty" }] })
		const group = root.querySelector('[aria-colspan="2"]')
		expect(group.classList.contains("sticky")).toBe(false)
		expect(root.querySelector('[data-header-cell="name"]').classList.contains("sticky")).toBe(true)
	})
})

describe("Fusion report column resize", () => {
	it("has no permanent column filters and resizes/reset widths with pointer and keyboard", async () => {
		const root = await mount(ReportTable, tableProps())
		expect(root.querySelector('[data-column-filter]')).toBeNull()
		const handle = root.querySelector('[aria-label="Resize Item"]')
		handle.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }))
		await nextTick()
		expect(root.querySelector('[data-report-header]').style.gridTemplateColumns).toContain('170px')
		handle.dispatchEvent(new MouseEvent("pointerdown", { clientX: 100, bubbles: true }))
		document.dispatchEvent(new MouseEvent("pointermove", { clientX: 140 }))
		document.dispatchEvent(new MouseEvent("pointerup"))
		await nextTick()
		expect(root.querySelector('[data-report-header]').style.gridTemplateColumns).toContain('210px')
		handle.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))
		await nextTick()
		expect(root.querySelector('[data-report-header]').style.gridTemplateColumns).toContain('160px')
	})
})

describe("Fusion report grid parity", () => {
	it("pins and unpins any column; a pinned column sticks after the pinned ones before it", async () => {
		vi.spyOn(Element.prototype, "getBoundingClientRect").mockReturnValue({ width: 160 })
		const root = await mount(ReportTable, tableProps())
		const cell = (fieldname) => root.querySelector(`[data-header-cell="${fieldname}"]`)
		const bodyCell = (index) => root.querySelector('[data-row="0"]').querySelectorAll('[role="cell"]')[index]
		expect([cell("name").classList.contains("sticky"), cell("qty").classList.contains("sticky")]).toEqual([true, false])
		root.querySelector('[data-pin="qty"]').click()
		await nextTick()
		expect([cell("qty").style.left, bodyCell(2).style.left]).toEqual(["160px", "160px"])
		expect(root.querySelector('[data-pin="qty"]').getAttribute("aria-label")).toBe("Unpin Quantity")
		root.querySelector('[data-pin="name"]').click()
		await nextTick()
		expect([cell("name").classList.contains("sticky"), cell("qty").style.left, bodyCell(0).style.left]).toEqual([false, "0px", ""])
	})

	it("keeps the sort control clear of the pin: the pin follows the label in the flow and both click", async () => {
		const sort = vi.fn()
		const pin = vi.fn()
		const root = await mount(ReportHeader, { columns, filters: {}, gridTemplate: "64px 64px 64px", canQuery: true, frozenLeft: { name: 0 }, onSort: sort, onPin: pin })
		const sortButton = root.querySelector('[data-header-cell="qty"] button')
		const pinButton = root.querySelector('[data-pin="qty"]')
		expect(sortButton.nextElementSibling).toBe(pinButton)
		expect(pinButton.classList.contains("absolute")).toBe(false)
		expect(pinButton.classList.contains("shrink-0")).toBe(true)
		expect(pinButton.classList.contains("group-hover/header:grid")).toBe(true)
		expect(root.querySelector('[data-pin="name"]').classList.contains("grid")).toBe(true)
		sortButton.click()
		pinButton.click()
		expect(sort).toHaveBeenCalledExactlyOnceWith("qty")
		expect(pin).toHaveBeenCalledExactlyOnceWith("qty")
	})

	it("always shows the pin of an unpinned column on touch screens, where hover does not apply", async () => {
		const root = await mount(ReportHeader, { columns, filters: {}, gridTemplate: "64px 64px 64px", canQuery: true, frozenLeft: { name: 0 } })
		const pinButton = root.querySelector('[data-pin="qty"]')
		expect(pinButton.classList.contains("hidden")).toBe(true)
		expect(pinButton.classList.contains("pointer-coarse:grid")).toBe(true)
	})

	it("shows the column filter row and filters after typing stops", async () => {
		const filter = vi.fn()
		const root = await mount(ReportHeader, { columns, filters: {}, gridTemplate: "160px 240px 80px", showFilters: true, canQuery: true, onFilter: filter })
		vi.useFakeTimers()
		try {
			const input = root.querySelector('[data-column-filter="qty"]')
			input.value = ">10"
			input.dispatchEvent(new Event("input"))
			expect(filter).not.toHaveBeenCalled()
			vi.advanceTimersByTime(300)
			expect(filter).toHaveBeenCalledWith("qty", ">10")
		} finally {
			vi.useRealTimers()
		}
	})

	it("gives every leaf column its own filter under a merged (colspan) header", async () => {
		const header = [{ label: "Details", children: [{ fieldname: "name" }, { fieldname: "description" }] }, { fieldname: "qty" }]
		const root = await mount(ReportHeader, { columns, filters: { description: "long" }, gridTemplate: "160px 240px 80px", header, showFilters: true, canQuery: true })
		expect(root.querySelector('[aria-colspan="2"]')).not.toBeNull()
		expect([...root.querySelectorAll("[data-column-filter]")].map((input) => input.dataset.columnFilter)).toEqual(["name", "description", "qty"])
		expect(root.querySelector('[data-column-filter="description"]').value).toBe("long")
	})

	it("shows a struck row's cell red and struck through", async () => {
		const struck = [{ ...columns[0], struck: (row) => row.name === "Item 1" }, ...columns.slice(1)]
		const root = await mount(ReportTable, tableProps({ columns: struck }))
		const cell = (position) => root.querySelector(`[data-row="${position}"] [data-struck]`)
		expect(cell(0)).toBeNull()
		expect(cell(1).textContent).toBe("Item 1")
		expect(cell(1).classList.contains("line-through")).toBe(true)
		expect(cell(1).classList.contains("text-ink-red-4")).toBe(true)
	})

	it("uses Fusion's 38px rows and 34px header in the report variant", async () => {
		const root = await mount(ReportTable, tableProps({ variant: "report" }))
		expect(root.querySelector("[data-report-table]").classList.contains("[--row-height:38px]")).toBe(true)
		expect(root.querySelector('[data-header-cell="name"]').classList.contains("min-h-[34px]")).toBe(true)
	})
})

it("drags a size header group as one unit and leaves its columns fixed inside it", async () => {
	const reorder = vi.fn()
	const sized = [{ fieldname: "name", label: "Item" }, { fieldname: "size1", label: "S" }, { fieldname: "size2", label: "M" }]
	const header = [{ fieldname: "name" }, { label: "Kids", children: [{ fieldname: "size1" }, { fieldname: "size2" }] }]
	const root = await mount(ReportHeader, { columns: sized, header, gridTemplate: "1fr 1fr 1fr", filters: {}, reorderable: true, onReorder: reorder })
	const units = [...root.querySelectorAll("[data-drag-unit]")].map((cell) => cell.dataset.dragUnit)
	expect(units).toEqual(["name", "group:size1"])
	const transfer = { setData: vi.fn(), effectAllowed: "" }
	const fire = (unit, type) => {
		const event = new Event(type, { bubbles: true, cancelable: true })
		event.dataTransfer = transfer
		root.querySelector(`[data-drag-unit="${unit}"]`).dispatchEvent(event)
	}
	fire("group:size1", "dragstart")
	await nextTick()
	fire("name", "dragover")
	fire("name", "drop")
	expect(reorder).toHaveBeenCalledWith("group:size1", "name")
})

it("shows a chevron per subtotal row and Expand all in the header of a collapsible report", async () => {
	const toggle = vi.fn()
	const expandAll = vi.fn()
	const fetchRows = async () => [
		{ position: 0, row: 0, values: { name: "P1", description: "", qty: 6 }, run: { start: 0, end: 0 }, group: { level: 0, isExpanded: false } },
		{ position: 1, row: 4, values: { name: "visit", description: "", qty: 1 }, run: { start: 1, end: 1 }, group: null },
	]
	const root = await mount(ReportTable, tableProps({ fetchRows, collapsible: true, onToggle: toggle, onExpandAll: expandAll }))
	const chevrons = root.querySelectorAll("[data-group-toggle]")
	expect([chevrons.length, chevrons[0].getAttribute("aria-expanded")]).toEqual([1, "false"])
	chevrons[0].click()
	root.querySelector("[data-row='0']").click()
	expect(toggle.mock.calls).toEqual([[0], [0]])
	root.querySelector("[data-expand-all]").click()
	expect(expandAll).toHaveBeenCalledWith(true)
})

it("keeps group chevrons beside the row checkboxes of a selectable grouped report", async () => {
	const toggle = vi.fn()
	const open = vi.fn()
	const fetchRows = async () => [
		{ position: 0, row: 0, values: { name: "Partner", qty: 6, _k: "subtotal" }, run: { start: 0, end: 0 }, group: { level: 0, isExpanded: true } },
		{ position: 1, row: 1, values: { name: "Customer", qty: 6 }, run: { start: 1, end: 1 }, group: null },
	]
	const root = await mount(ReportTable, tableProps({ fetchRows, collapsible: true, selectedKeys: new Set(), rowKey: (row) => row.name, onToggle: toggle, onRowClick: open }))
	expect(root.querySelectorAll("[data-group-toggle]")).toHaveLength(1)
	expect(root.querySelector('[data-row="0"] input')).toBeNull()
	expect(root.querySelector('[data-row="1"] input[type="checkbox"]')).not.toBeNull()
	root.querySelector("[data-row='0']").click()
	root.querySelector("[data-row='1']").click()
	expect(toggle.mock.calls).toEqual([[0]])
	expect(open).toHaveBeenCalledWith(expect.objectContaining({ name: "Customer" }))
	expect(root.querySelector("[data-select-all]")).not.toBeNull()
	expect(root.querySelector("[data-expand-all]")).not.toBeNull()
})

it("selects or clears every row from the header checkbox", async () => {
	const selectAll = vi.fn()
	const root = await mount(ReportTable, tableProps({ selectedKeys: new Set(["Item 0"]), rowKey: (row) => row.name, selectionState: "some", onSelectAll: selectAll }))
	const box = root.querySelector("[data-select-all]")
	expect([box.checked, box.indeterminate, box.getAttribute("aria-label")]).toEqual([false, true, "Select all rows"])
	box.click()
	expect(selectAll).toHaveBeenLastCalledWith(true)
	app.unmount()
	const all = await mount(ReportTable, tableProps({ selectedKeys: new Set(["Item 0", "Item 1"]), rowKey: (row) => row.name, selectionState: "all", onSelectAll: selectAll }))
	const checked = all.querySelector("[data-select-all]")
	expect([checked.checked, checked.indeterminate]).toEqual([true, false])
	checked.click()
	expect(selectAll).toHaveBeenLastCalledWith(false)
})

describe("report table copy", () => {
	function copy(root) {
		const data = {}
		const event = new Event("copy", { bubbles: true, cancelable: true })
		event.clipboardData = { setData: (type, value) => (data[type] = value) }
		root.querySelector("[data-row='0'] [data-cell]").dispatchEvent(event)
		return { data, prevented: event.defaultPrevented }
	}

	function selectBetween(start, end) {
		const range = document.createRange()
		range.setStart(start, 0)
		range.setEnd(end, end.childNodes.length)
		getSelection().removeAllRanges()
		getSelection().addRange(range)
	}

	it("copies dragged rows as tab-separated cells and an HTML table", async () => {
		const root = await mount(ReportTable, tableProps())
		const cells = root.querySelectorAll("[data-row] [data-cell]")
		selectBetween(cells[0], cells[cells.length - 1])
		const { data, prevented } = copy(root)
		expect(prevented).toBe(true)
		expect(data["text/plain"].split("\n")).toHaveLength(2)
		expect(data["text/plain"].split("\n")[0].split("\t")[0]).toBe("Item 0")
		expect(data["text/html"]).toMatch(/^<table><tbody><tr><td>Item 0<\/td>/)
	})

	it("leaves a copy inside one cell to the browser", async () => {
		const root = await mount(ReportTable, tableProps())
		const cell = root.querySelector("[data-row='0'] [data-cell]")
		selectBetween(cell, cell)
		const { data, prevented } = copy(root)
		expect(prevented).toBe(false)
		expect(data).toEqual({})
	})
})

describe("row action menu and selectable rows", () => {
	const menu = {
		icon: "more",
		label: "Actions",
		items: [
			{ key: "send", label: "Send on WhatsApp", icon: "whatsapp" },
			{ key: "pdf", label: "Download PDF", icon: "download" },
		],
	}

	it("opens a menu of row actions and emits the chosen one with the row", async () => {
		const action = vi.fn()
		const root = await mount(ReportTable, tableProps({ rowAction: menu, onRowAction: action }))
		root.querySelector('[data-row="1"] [data-row-action]').click()
		await nextTick()
		const items = [...document.body.querySelectorAll("[data-row-action-item]")]
		expect(items.map((item) => item.textContent.trim())).toEqual(["Send on WhatsApp", "Download PDF"])
		items[0].click()
		await new Promise((resolve) => setTimeout(resolve))
		expect(action).toHaveBeenCalledWith(expect.objectContaining({ name: "Item 1" }), menu.items[0])
		expect(document.body.querySelector("[data-row-action-item]")).toBeNull()
	})

	it("keeps a single row action a plain button", async () => {
		const action = vi.fn()
		const single = { icon: "download", label: "Download PDF" }
		const root = await mount(ReportTable, tableProps({ rowAction: single, onRowAction: action }))
		root.querySelector('[data-row="0"] [data-row-action]').click()
		expect(action).toHaveBeenCalledWith(expect.objectContaining({ name: "Item 0" }))
	})

	it("gives subtotal rows no checkbox", async () => {
		const fetchRows = async () => [
			{ position: 0, values: { name: "Partner", _k: "subtotal" } },
			{ position: 1, values: { name: "Item 1", qty: 1 } },
		]
		const root = await mount(ReportTable, tableProps({ fetchRows, selectedKeys: new Set(), rowKey: (row) => row.name }))
		expect(root.querySelector('[data-row="0"] input')).toBeNull()
		expect(root.querySelector('[data-row="1"] input')).not.toBeNull()
	})
})
