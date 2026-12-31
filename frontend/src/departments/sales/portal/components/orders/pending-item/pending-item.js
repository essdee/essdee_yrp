/** Fusion PendingItemDetailDialog rules over the Customerwise Pending rows (one per order line). */

const ATTRIBUTE_PREFIX = "attribute_"

/** A line's selection key: the order rows it shows (`so_details`), unique per drill-down row. */
export const getLineKey = (row) => row.so_details

const toLine = (row) => ({ order: row.order, rows: String(row.so_details || "").split(",").filter(Boolean) })

/** Make Picklist (Fusion makePickListItemwise): the lines whose selection differs from their saved pick
 * state, so a pick made elsewhere since the run is never undone. */
export function getPicklistLines(rows, selected) {
	const keys = new Set(selected)
	return rows
		.filter((row) => keys.has(getLineKey(row)) !== Boolean(row.pick_listed))
		.map((row) => ({ ...toLine(row), is_pick_listed: keys.has(getLineKey(row)) ? 1 : 0 }))
}

export function getCloseLines(rows) {
	return rows.map(toLine)
}

export function getTotalBoxes(rows) {
	return rows.reduce((sum, row) => sum + Number(row.total || 0), 0)
}

/** The size columns of the drill-down (stacked size slots or Quantity). */
export function getSizeColumns(columns) {
	return columns.filter((column) => !column.hidden && (column.lines?.length || column.fieldname === "qty"))
}

/** The item's Stock row: the parent group's last row (its Order row, then its Stock row). */
export function getStockRow(groupRows) {
	return groupRows.length > 1 ? groupRows[groupRows.length - 1] : null
}

/** Compare shared variant attributes only: the detail report omits the dependent attribute
 * (for example Stage) that the parent Stock row still carries. */
function isSameItem(row, stockRow) {
	return Object.keys(stockRow)
		.filter((fieldname) => fieldname.startsWith(ATTRIBUTE_PREFIX) && Object.hasOwn(row, fieldname))
		.every((fieldname) => (stockRow[fieldname] ?? null) === (row[fieldname] ?? null))
}

/** Fusion AdjustedPendingStock: stock less the selected rows' pending boxes x multiplier, per size.
 * Both reports already convert stock-UOM pieces to boxes; keep fractional and negative balances. */
export function getAvailableStock(sizeColumns, stockRow, selectedRows) {
	const rows = selectedRows.filter((row) => isSameItem(row, stockRow))
	return Object.fromEntries(
		sizeColumns.map(({ fieldname }) => [
			fieldname,
			Number(stockRow[fieldname] || 0) - rows.reduce((sum, row) => sum + Number(row[fieldname] || 0) * Number(row.multiplier || 1), 0),
		]),
	)
}
