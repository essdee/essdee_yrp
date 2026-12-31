import { createStore } from "./columns"
import { getRowTest } from "./filters"
import { getTerms, searchRows } from "./search"

export const GROUP_FIELD = "_g"
export const KIND_FIELD = "_k"
/** A grouped row's depth (0 for a first-level subtotal); a report with it opens with its groups collapsed. */
export const LEVEL_FIELD = "_l"
/** Rows that count in the totals; a `detail` row is data left out of them (an item's Stock row under its Order row). */
const NORMAL_KINDS = new Set([null, "normal"])
const DATA_KINDS = new Set([...NORMAL_KINDS, "detail"])

function identity(length) {
	const view = new Uint32Array(length)
	for (let row = 0; row < length; row += 1) view[row] = row
	return view
}

function keep(rows, test) {
	const result = new Uint32Array(rows.length)
	let length = 0
	for (const row of rows) if (test(row)) result[length++] = row
	return result.slice(0, length)
}

/** Sort key per row: natural rank for text, the value for numbers and dates; null for empty cells. */
function getSortKey(store) {
	if (store.kind === "text") return (row) => (store.codes[row] < 0 ? null : store.ranks[store.codes[row]])
	return (row) => (store.isNull(row) ? null : store.values[row])
}

/** Stable sort with empty cells last in both directions. `groupOf` keeps groups together (span sort) and
 * `keyOf` names the row whose cell orders the group. */
function sortRows(rows, store, order, groupOf = (row) => row, keyOf = groupOf) {
	const key = getSortKey(store)
	const direction = order === "desc" ? -1 : 1
	return rows.slice().sort((a, b) => {
		const left = key(keyOf(a))
		const right = key(keyOf(b))
		if (left !== right) {
			if (left === null) return 1
			if (right === null) return -1
			return (left < right ? -1 : 1) * direction
		}
		return groupOf(a) - groupOf(b) || a - b
	})
}

/** Frappe's report footer: Percent is the mean, other numbers sum; `last` is the value of the last row in result
 * order whatever the sort (a running balance); `total` comes from the server column. Subtotal, heading and detail
 * rows are left out, as in the export. */
function getTotals(rows, stores, kinds) {
	const totals = {}
	for (const store of stores) {
		if (store.kind !== "number" || store.column.total === "none" || !store.column.total) continue
		let sum = 0
		let count = 0
		let lastRow = -1
		for (const row of rows) {
			if (store.isNull(row) || !NORMAL_KINDS.has(kinds.get(row))) continue
			sum += store.values[row]
			count += 1
			lastRow = Math.max(lastRow, row)
		}
		if (!count) {
			if (!rows.length && store.column.total === "sum") totals[store.column.fieldname] = 0
			continue
		}
		if (store.column.total === "mean") totals[store.column.fieldname] = sum / count
		else if (store.column.total === "last") totals[store.column.fieldname] = store.values[lastRow]
		else totals[store.column.fieldname] = sum
	}
	return totals
}

/** Runs of equal group id over the view: first and last view position of each row's run. */
function getRuns(view, group) {
	const starts = new Uint32Array(view.length)
	const ends = new Uint32Array(view.length)
	for (let position = 0; position < view.length; position += 1) {
		const isSame = position > 0 && group.values[view[position]] === group.values[view[position - 1]]
		starts[position] = isSame ? starts[position - 1] : position
	}
	for (let position = view.length - 1; position >= 0; position -= 1) {
		const isSame = position < view.length - 1 && starts[position + 1] === starts[position]
		ends[position] = isSame ? ends[position + 1] : position
	}
	return { starts, ends }
}

/** Positions of `rows` under expanded subtotals only: a row deeper than a collapsed subtotal before it is
 * hidden until a row at that subtotal's depth or above. */
function collapseRows(rows, levels, kinds, expanded) {
	const result = new Uint32Array(rows.length)
	let length = 0
	let collapsedDepth = Infinity
	for (const row of rows) {
		const depth = levels.values[row]
		if (depth > collapsedDepth) continue
		result[length++] = row
		collapsedDepth = kinds.get(row) === "subtotal" && !expanded.has(row) ? depth : Infinity
	}
	return result.slice(0, length)
}

/** Columnar report rows with Frappe-datatable filters, Fusion search, natural sort, totals, row-span runs and,
 * for a report with group levels, collapsible groups (all collapsed at first, as Fusion). */
export function createEngine() {
	let stores = []
	let byField = {}
	let spanFields = []
	let loaded = 0
	let view = new Uint32Array(0)
	let fullView = view
	let runs = null
	let hasLevels = false
	let hasDetails = false
	let expanded = new Set()
	let summary = { length: 0, groups: 0, totals: {}, isGrouped: false, isFiltered: false }

	function reset({ columns, rowCount, spans = {} }) {
		const internal = [
			{ fieldname: GROUP_FIELD, type: "int", hidden: true },
			{ fieldname: KIND_FIELD, type: "text", hidden: true },
			{ fieldname: LEVEL_FIELD, type: "int", hidden: true },
		]
		stores = [...columns, ...internal].map((column) => createStore(column, rowCount))
		byField = Object.fromEntries(stores.map((store) => [store.column.fieldname, store]))
		spanFields = spans.row_span_columns ?? []
		loaded = 0
		view = fullView = new Uint32Array(0)
		runs = null
		hasLevels = false
		hasDetails = false
		expanded = new Set()
	}

	/** Add one server chunk (`{n, c}`); a column is a plain list or `{d: uniques, i: ids}`. */
	function append({ n, c }) {
		for (const [fieldname, column] of Object.entries(c)) {
			const store = byField[fieldname]
			if (!store) throw new Error(`Report chunk has an unknown column "${fieldname}"`)
			const values = Array.isArray(column) ? column : column.i.map((id) => (id < 0 ? null : column.d[id]))
			for (let index = 0; index < n; index += 1) store.set(loaded + index, values[index])
		}
		loaded += n
		view = fullView = identity(loaded)
		runs = spanFields.length ? getRuns(view, byField[GROUP_FIELD]) : null
		return loaded
	}

	function finish() {
		for (const store of stores) store.finish()
		const levels = byField[LEVEL_FIELD]
		hasLevels = loaded > 0 && !levels.isNull(0)
		hasDetails = identity(loaded).some((row) => byField[KIND_FIELD].get(row) === "detail")
	}

	/** Groups collapse only while grouped without filters or search; a match shows its whole group. */
	const isCollapsing = () => hasLevels && summary.isGrouped && !summary.isFiltered

	function isSubtotal(row) {
		return byField[KIND_FIELD].get(row) === "subtotal"
	}

	/** The displayed view of the queried rows, with the collapsed groups' rows left out. */
	function showRows() {
		view = isCollapsing() ? collapseRows(fullView, byField[LEVEL_FIELD], byField[KIND_FIELD], expanded) : fullView
		runs = summary.isGrouped ? getRuns(view, byField[GROUP_FIELD]) : null
		return { ...summary, length: view.length, isCollapsible: hasLevels && summary.isGrouped }
	}

	/** Expand or collapse one subtotal row's group (by its report row). */
	function toggle({ row }) {
		if (!expanded.delete(row)) expanded.add(row)
		return showRows()
	}

	/** Expand every group, or collapse them all. */
	function expandAll({ expand }) {
		expanded = new Set(expand ? identity(loaded).filter(isSubtotal) : [])
		return showRows()
	}

	/** A row's merged group; a row without one is its own group. */
	function getGroupId(row) {
		const group = byField[GROUP_FIELD]
		return group.isNull(row) ? -1 - row : group.values[row]
	}

	/** Whole groups with at least one row passing `test`, so a filter never splits a merged cell. */
	function keepGroups(rows, test) {
		const matched = new Set()
		for (const row of rows) if (test(row)) matched.add(getGroupId(row))
		return keep(rows, (row) => matched.has(getGroupId(row)))
	}

	/** Search terms AND together; grouped, each term may match any row of the group. */
	function search(rows, text, isGrouped) {
		const searchable = stores.filter((store) => !store.column.hidden)
		if (!isGrouped) return searchRows(rows, searchable, text)
		for (const term of getTerms(text)) {
			const hits = new Uint8Array(loaded)
			for (const row of searchRows(rows, searchable, term)) hits[row] = 1
			rows = keepGroups(rows, (row) => hits[row] === 1)
		}
		return rows
	}

	/** Rebuild the view. Filters and search keep or drop whole groups, so merged cells stay; a sort on a column
	 * that is not a span column turns grouping off, except in a report with detail rows (an item's Order and
	 * Stock rows), where every sort moves whole groups by their main row. */
	function query({ search: text = "", filters = {}, sort = null } = {}) {
		const hasSpans = spanFields.length > 0
		const isGrouped = hasSpans && (hasDetails || !sort || spanFields.includes(sort.fieldname))
		const filterRows = isGrouped ? keepGroups : keep
		let rows = identity(loaded)
		if (hasSpans && !isGrouped) rows = keep(rows, (row) => DATA_KINDS.has(byField[KIND_FIELD].get(row)))
		for (const [fieldname, keyword] of Object.entries(filters)) {
			const test = byField[fieldname] && getRowTest(byField[fieldname], keyword)
			if (test) rows = filterRows(rows, test)
		}
		rows = search(rows, text, isGrouped)
		if (sort?.fieldname && byField[sort.fieldname]) {
			rows = isGrouped ? sortGroups(rows, byField[sort.fieldname], sort.order) : sortRows(rows, byField[sort.fieldname], sort.order)
		}
		fullView = rows
		const groups = hasSpans ? countGroups(rows) : rows.length
		const isFiltered = Boolean(text.trim()) || Object.keys(filters).length > 0
		summary = { length: rows.length, groups, totals: getTotals(rows, stores, byField[KIND_FIELD]), isGrouped, isFiltered }
		return showRows()
	}

	/** Items in the view: rows of one group (an item's Order and Stock rows) count once. */
	function countGroups(rows) {
		const seen = new Set()
		for (const row of rows) seen.add(getGroupId(row))
		return seen.size
	}

	/** Whole groups in sort order, keyed on the group's first row, or with detail rows on its main row. */
	function sortGroups(rows, store, order) {
		const starts = getGroupStarts(rows)
		const keys = hasDetails ? getMainRows(rows, starts) : starts
		return sortRows(rows, store, order, (row) => starts[row], (row) => keys[row])
	}

	/** Each row's group main row: the group's first normal row (an item's Order row), else its first row. */
	function getMainRows(rows, starts) {
		const mains = new Map()
		for (const row of rows) {
			if (NORMAL_KINDS.has(byField[KIND_FIELD].get(row)) && !mains.has(starts[row])) mains.set(starts[row], row)
		}
		const keys = new Uint32Array(loaded)
		for (const row of rows) keys[row] = mains.get(starts[row]) ?? starts[row]
		return keys
	}

	/** Each row's group start row (original order), so a span sort moves whole groups. */
	function getGroupStarts(rows) {
		const groups = byField[GROUP_FIELD].values
		const starts = new Uint32Array(loaded)
		let start = 0
		for (let position = 0; position < rows.length; position += 1) {
			const row = rows[position]
			if (position === 0 || groups[row] !== groups[rows[position - 1]]) start = row
			starts[row] = start
		}
		return starts
	}

	/** Visible rows from view position `start`: cell values plus the row's span run when grouped. */
	function getRows(start, count) {
		const rows = []
		for (let position = start; position < Math.min(start + count, view.length); position += 1) {
			const row = view[position]
			const values = getValues(row)
			const run = runs ? { start: runs.starts[position], end: runs.ends[position] } : null
			const group = hasLevels && summary.isGrouped && isSubtotal(row) ? { level: byField[LEVEL_FIELD].values[row], isExpanded: !isCollapsing() || expanded.has(row) } : null
			rows.push({ position, row, values, run, group })
		}
		return rows
	}

	/** View positions in display order, collapsed groups included, for export of the current view. */
	function getView() {
		return fullView.slice()
	}

	function getValues(row) {
		return Object.fromEntries(stores.map((store) => [store.column.fieldname, store.get(row)]))
	}

	/** Every loaded row's values in report order, whatever the view (a drill-down's selection). */
	function getAll() {
		return Array.from({ length: loaded }, (_, row) => getValues(row))
	}

	/** The values of one group's rows in report order (an item's Order and Stock rows). */
	function getGroup(group) {
		const groups = byField[GROUP_FIELD]
		const rows = []
		for (let row = 0; row < loaded; row += 1) if (groups.get(row) === group) rows.push(getValues(row))
		return rows
	}

	return { reset, append, finish, query, toggle, expandAll, getRows, getView, getAll, getGroup, get loaded() { return loaded } }
}
