export const SUMMARY_STATUS = { 0: "Draft", 1: "Submitted", 2: "Cancelled" }

/** Derived Retail Order states; the server owns their filters (`retail/lists.py`). */
export const RETAIL_STATES = ["Not Processed", "Draft Primary", "In Summary", "Summary Submitted", "Submitted Primary", "Cancelled"]

/** Fusion searches raw values, the displayed state and the original serial within the loaded page. */
export function filterRetailRows(rows, text, start = 0) {
	const term = String(text ?? "").trim().toLowerCase()
	if (!term) return rows
	return rows.filter((row, index) => [...Object.values(row), row.state ?? SUMMARY_STATUS[row.docstatus], start + index + 1]
		.some((value) => String(value ?? "").toLowerCase().includes(term)))
}

/** Sales person name, else the Sales Person id when the name is not readable. */
export function getSalesPersonLabel(row) {
	return row.sales_person_name || row.sales_person || ""
}

/** Fusion's retail XLSX exports keep API dates verbatim, including timestamp precision. */
export function getRetailExportColumns(columns) {
	return columns.map((column) => ["date", "datetime"].includes(column.type) ? { ...column, type: "data" } : column)
}
