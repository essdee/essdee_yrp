import { downloadList } from "@/api/reports"
import { fetchLinkTitle, hasLinkTitle } from "@/components/ui/link-search"
import { formatCell, formatDate, formatDatetime } from "@/components/list/format"

const NUMERIC_TYPES = new Set(["currency", "float", "int", "percent"])

function getExportValue(column, row, serial) {
	const value = column.format ? column.format(row[column.fieldname], row) : row[column.fieldname]
	if (column.type === "index") return serial
	if (value === null || value === undefined) return null
	if (column.labels) return column.labels[value] ?? String(value)
	if (column.type === "link") return formatCell(column, row)
	if (column.type === "date") return formatDate(value)
	if (column.type === "datetime") return formatDatetime(value)
	if (NUMERIC_TYPES.has(column.type)) return Number(value) || 0
	return String(value)
}

/** Fusion's list sheet: one header row, then the rows; numbers stay numbers, the rest is display text. */
export function toTable(columns, rows, rowNumbers) {
	return {
		columns: columns.map((column) => ({ label: column.label, type: column.exportType ?? (column.type === "index" ? "int" : column.type) })),
		rows: rows.map((row, index) => columns.map((column) => getExportValue(column, row, rowNumbers?.[index] ?? index + 1))),
	}
}

/** Save the table as `<title>.<fileFormat>` (xlsx or pdf), written by the server's report export writers. */
export async function downloadTable({ title, sheetTitle, fileFormat, columns, rows, rowNumbers, details }) {
	for (const column of columns.filter((column) => column.type === "link" && hasLinkTitle(column.doctype))) {
		await Promise.all([...new Set(rows.map((row) => row[column.fieldname]).filter(Boolean))].map((value) => fetchLinkTitle(column.doctype, value)))
	}
	return downloadList({ title, ...(sheetTitle ? { sheetTitle } : {}), ...(details ? { details } : {}), fileFormat, ...toTable(columns, rows, rowNumbers) })
}
