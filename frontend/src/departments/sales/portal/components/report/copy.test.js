// @vitest-environment jsdom
import { describe, expect, it } from "vitest"
import { getSelectedCells, toClipboardTable } from "./copy"

describe("toClipboardTable", () => {
	it("joins a single row with tabs and wraps it in one table row", () => {
		expect(toClipboardTable([["ESSDEE GYM VEST", "231", "1,825"]])).toEqual({
			text: "ESSDEE GYM VEST\t231\t1,825",
			html: "<table><tbody><tr><td>ESSDEE GYM VEST</td><td>231</td><td>1,825</td></tr></tbody></table>",
		})
	})

	it("separates rows with newlines and no trailing newline", () => {
		const { text, html } = toClipboardTable([["A", "1"], ["B", "2"], ["C", "3"]])
		expect(text).toBe("A\t1\nB\t2\nC\t3")
		expect(html.match(/<tr>/g)).toHaveLength(3)
	})

	it("keeps partial first and last rows as selected", () => {
		expect(toClipboardTable([["7,385", "18,920"], ["2", "POLO", "45"], ["3", "ALPHA"]]).text).toBe("7,385\t18,920\n2\tPOLO\t45\n3\tALPHA")
	})

	it("keeps empty and dash cells in their column", () => {
		const { text, html } = toClipboardTable([["A", "", "-", "5"]])
		expect(text).toBe("A\t\t-\t5")
		expect(html).toContain("<td>A</td><td></td><td>-</td><td>5</td>")
	})

	it("flattens whitespace inside a cell and escapes markup", () => {
		const { text, html } = toClipboardTable([["Hold\tBy\nParty", "<b>&</b>"]])
		expect(text).toBe("Hold By Party\t<b>&</b>")
		expect(html).toContain("<td>Hold By Party</td><td>&lt;b&gt;&amp;&lt;/b&gt;</td>")
	})
})

function grid(rows) {
	document.body.innerHTML = `<div id="root">${rows
		.map((cells) => `<div role="row">${cells.map((cell) => `<div role="cell" data-cell><span>${cell}</span></div>`).join("")}</div>`)
		.join("")}</div>`
	return document.getElementById("root")
}

function select(root, [startRow, startCell], [endRow, endCell], { startOffset = 0, endOffset } = {}) {
	const cell = (row, index) => root.querySelectorAll('[role="row"]')[row].querySelectorAll("[data-cell]")[index].firstChild.firstChild
	const range = document.createRange()
	const end = cell(endRow, endCell)
	range.setStart(cell(startRow, startCell), startOffset)
	range.setEnd(end, endOffset ?? end.length)
	return range
}

describe("getSelectedCells", () => {
	const rows = [
		["1", "ESSDEE", "231", "-"],
		["2", "POLO", "45", ""],
		["3", "ALPHA", "5", "6,701"],
	]

	it("reads every selected cell of one row", () => {
		const root = grid(rows)
		expect(getSelectedCells(select(root, [0, 0], [0, 3]), root)).toEqual([["1", "ESSDEE", "231", "-"]])
	})

	it("reads partial first and last rows across three rows", () => {
		const root = grid(rows)
		expect(getSelectedCells(select(root, [0, 1], [2, 1]), root)).toEqual([["ESSDEE", "231", "-"], ["2", "POLO", "45", ""], ["3", "ALPHA"]])
	})

	it("leaves a selection inside one cell to the browser", () => {
		const root = grid(rows)
		expect(getSelectedCells(select(root, [1, 1], [1, 1], { startOffset: 1, endOffset: 3 }), root)).toBeNull()
	})

	it("ignores a selection outside the table", () => {
		const root = grid(rows)
		document.body.insertAdjacentHTML("beforeend", "<p id='outside'>text</p>")
		const range = document.createRange()
		range.selectNodeContents(document.getElementById("outside"))
		expect(getSelectedCells(range, root)).toBeNull()
	})
})
