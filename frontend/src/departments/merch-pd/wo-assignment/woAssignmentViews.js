import { MERCH_PD_ROUTES } from "../merchPdRoutes.js"

export const WO_ASSIGNMENT_DOCTYPE = "SD YRP Work Order Assignment"
export const TRACKER_TABS = ["Pending", "Open", "WO Created", "Closed", "Cancelled", "All"]

const LIST_PATH = "/merch-pd/work-order-assignments"
export const WO_ASSIGNMENT_ROUTES = {
	department: "Merch PD",
	departmentPath: "/merch-pd",
	listPath: LIST_PATH,
	list: MERCH_PD_ROUTES.workOrderAssignments,
	new: MERCH_PD_ROUTES.workOrderAssignmentNew,
	view: MERCH_PD_ROUTES.workOrderAssignment,
	workOrderPath: (name) => `${LIST_PATH}/work-orders/${encodeURIComponent(name)}`,
	bulkWorkOrderPath: (name) => `${LIST_PATH}/bulk-work-orders/${encodeURIComponent(name)}`,
	processCostPath: (name) => `/merch/process-costs/${encodeURIComponent(name)}`,
}

const quantity = (value) => Number(value) || 0

export const isCellAvailable = (cell) => Boolean(cell) && quantity(cell.remaining) > 0 && !cell.taken

/** Row, column or All toggle: ticks every free cell at its remaining (a typed quantity is kept), or unticks them all. */
export function toggleCells(picks, cells) {
	const next = new Map(picks)
	const live = cells.filter(isCellAvailable)
	const allOn = live.every((cell) => next.has(cell.key))
	for (const cell of live) allOn ? next.delete(cell.key) : next.set(cell.key, next.get(cell.key) ?? quantity(cell.remaining))
	return next
}

/** A typed quantity above 0 ticks the cell; empty or 0 unticks it. */
export function setCellQuantity(picks, cell, value) {
	const next = new Map(picks)
	const typed = quantity(value)
	typed > 0 ? next.set(cell.key, typed) : next.delete(cell.key)
	return next
}

const pickedCells = (fabric, picks = {}) => fabric.cells.filter((cell) => picks[fabric.item]?.has(cell.key))
const pickedQuantity = (fabric, picks, cell) => quantity(picks[fabric.item].get(cell.key))

export function selectionTotals(fabrics, picks) {
	const cells = fabrics.flatMap((fabric) => pickedCells(fabric, picks).map((cell) => pickedQuantity(fabric, picks, cell)))
	return { count: cells.length, quantity: cells.reduce((sum, value) => sum + value, 0) }
}

const CELL_FIELDS = ["colour", "dia", "size", "reference_item_variant", "item_variant", "knit_colour", "knit_dia"]
export const cellKey = (cell) => cell.item_variant || cell.reference_item_variant || [cell.colour || "", cell.dia || "", cell.size || ""].join("|")

/** One lot row per cloth with ticked cells and its rate, in the shape the server saves. */
export function lotRowsFromPicks(lot, fabrics, picks, rates = {}) {
	return fabrics.map((fabric) => ({ fabric, cells: pickedCells(fabric, picks) })).filter(({ cells }) => cells.length).map(({ fabric, cells }) => {
		const rows = cells.map((cell) => ({ ...Object.fromEntries(CELL_FIELDS.map((field) => [field, cell[field] || null])), key: cell.key, quantity: pickedQuantity(fabric, picks, cell) }))
		return { lot, item: fabric.item, production_detail: fabric.production_detail, rate: rates[fabric.item] ?? null, quantity: rows.reduce((sum, row) => sum + row.quantity, 0), cells: rows }
	})
}

export function picksFromLots(lots, lot) {
	return Object.fromEntries(lots.filter((row) => row.lot === lot).map((row) => [row.item, new Map(row.cells.map((cell) => [cell.key || cellKey(cell), quantity(cell.quantity)]))]))
}

/** Cloths with ticked cells but no rate above 0; Assign waits for them. */
export const missingRates = (fabrics, picks, rates) => fabrics.filter((fabric) => picks[fabric.item]?.size && !(Number(rates[fabric.item]) > 0)).map((fabric) => fabric.item)

/** Each cloth's rate: the one already on the lot row, else the Process Cost rate the grid prefilled. */
export function ratesFromLots(lots, lot, fabrics) {
	const saved = Object.fromEntries(lots.filter((row) => row.lot === lot && Number(row.rate) > 0).map((row) => [row.item, row.rate]))
	return Object.fromEntries(fabrics.map((fabric) => [fabric.item, saved[fabric.item] ?? fabric.rate ?? null]))
}

/** Per colour: its dias (or sizes), "All dias" when every dia with a program in that colour is chosen. */
export function cellSummary(cells, fabric = null) {
	const groups = new Map()
	for (const cell of cells) {
		const row = cell.colour || "No Colour"
		const group = groups.get(row) || { row, cols: [], quantity: 0 }
		group.cols.push(cell.dia || cell.size || "")
		group.quantity += quantity(cell.quantity ?? cell.remaining)
		groups.set(row, group)
	}
	return [...groups.values()].map(({ row, cols, quantity: total }) => {
		const all = fabric ? fabric.cells.filter((cell) => cell.row === row && quantity(cell.program) > 0).map((cell) => cell.col) : []
		const isAll = all.length > 1 && all.every((col) => cols.includes(col))
		return { row, text: isAll ? `All ${(fabric.col_label || "Dia").toLowerCase()}s` : sortCols(cols).join(", "), quantity: total }
	})
}

const leadingNumber = (value) => Number.parseFloat(value)
/** Dias in number order; sizes keep the order they were picked in. */
function sortCols(cols) {
	return cols.every((col) => Number.isFinite(leadingNumber(col))) ? [...cols].sort((a, b) => leadingNumber(a) - leadingNumber(b)) : cols
}

export function rowsForTab(rows, tab) {
	if (tab === "All") return rows
	if (tab === "Pending") return rows.filter((row) => !["Closed", "Cancelled"].includes(row.status))
	return rows.filter((row) => row.status === tab)
}

export function tabCounts(rows) {
	return Object.fromEntries(TRACKER_TABS.map((tab) => [tab, rowsForTab(rows, tab).length]))
}

/** Per-line Close: any line not closed by hand yet, incl. one closed by a partial Work Order (frees its leftover). */
export const isClosable = (line) => !line.close_reason

export function assignmentActions(workspace, state) {
	const { record = {}, permissions = {}, lots = [] } = workspace || {}
	if (Number(record.docstatus) === 0) return [
		...((record.name ? permissions.can_write : permissions.can_create) ? [{ key: "save", label: "Save", icon: "pi pi-save", disabled: state.busy || !state.dirty, command: state.save }] : []),
		...(permissions.can_submit ? [{ key: "submit", label: "Save & Submit", icon: "pi pi-check", primary: true, disabled: state.busy, command: state.saveSubmit }] : []),
		...(permissions.can_delete && record.name ? [{ key: "delete", label: "Delete", icon: "pi pi-trash", severity: "danger", menuOnly: true, disabled: state.busy, command: state.remove }] : []),
	]
	if (Number(record.docstatus) !== 1) return []
	const open = lots.filter((line) => line.line_status === "Open")
	const notClosed = lots.filter((line) => line.line_status !== "Closed")
	return [
		...(open.length === 1 ? [{ key: "work-order", label: "Create Work Order", icon: "pi pi-plus", primary: true, disabled: state.busy, command: () => state.createWorkOrder(open[0]) }] : []),
		...(open.length > 1 ? [{ key: "bulk", label: `Create Bulk Work Order (${open.length} lots)`, icon: "pi pi-plus", primary: true, disabled: state.busy, command: state.createBulk }] : []),
		...(workspace.can_close && notClosed.length ? [{ key: "close", label: "Close", icon: "pi pi-lock", severity: "danger", disabled: state.busy, command: () => state.close(notClosed) }] : []),
		...(permissions.can_cancel && open.length && open.length === lots.length ? [{ key: "cancel", label: "Cancel", icon: "pi pi-ban", severity: "danger", menuOnly: true, disabled: state.busy, command: state.cancel }] : []),
	]
}

export function formatQuantity(value, uom = "") {
	const text = quantity(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })
	return uom ? `${text} ${uom}` : text
}

export const STATUS_TONES = { Draft: "neutral", Open: "warning", "WO Created": "info", Closed: "success", Cancelled: "danger" }

export const formatRate = (value) => Number(value || 0).toLocaleString("en-IN", { maximumFractionDigits: 3 })
