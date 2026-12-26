const ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }
const escapeHtml = (text) => text.replace(/[&<>"]/g, (char) => ESCAPES[char])
const flatten = (text) => text.replace(/\s+/g, " ").trim()

/** Spreadsheet clipboard payload, like a copied `<table>`: tab-separated cells, newline-separated rows, and an HTML table. */
export function toClipboardTable(rows) {
	const cells = rows.map((row) => row.map((cell) => flatten(String(cell ?? ""))))
	return {
		text: cells.map((row) => row.join("\t")).join("\n"),
		html: `<table><tbody>${cells.map((row) => `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join("")}</tr>`).join("")}</tbody></table>`,
	}
}

const getCellText = (cell) => {
	const parts = []
	const walker = cell.ownerDocument.createTreeWalker(cell, NodeFilter.SHOW_TEXT)
	while (walker.nextNode()) parts.push(walker.currentNode.nodeValue.trim())
	return parts.filter(Boolean).join(" ")
}

/** The `[data-cell]` texts of each `[role="row"]` under `root` that `range` touches; null when it touches fewer than two cells. */
export function getSelectedCells(range, root) {
	if (!range || range.collapsed || !root.contains(range.commonAncestorContainer)) return null
	const rows = [...root.querySelectorAll('[role="row"]')]
		.filter((row) => range.intersectsNode(row))
		.map((row) => [...row.querySelectorAll("[data-cell]")].filter((cell) => range.intersectsNode(cell)).map(getCellText))
		.filter((cells) => cells.length)
	return rows.flat().length > 1 ? rows : null
}
