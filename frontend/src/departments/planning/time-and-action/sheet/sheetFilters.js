import { getDateParts } from "../../../../utils/dateFormat.js"

/**
 * Excel-like column filters and multi-level sorts on loaded rows. A view is `{ filters, sorts }`:
 * `filters[key]` is `{ values: [text] }` ("" = blanks), `{ min, max }` or `{ from, to }` (ISO dates);
 * `sorts` is `[{ key, direction: "asc" | "desc" }]`, first level first.
 * An accessor reads a column: `type(column)` is text, number or date; `value` the raw value; `text` the shown text.
 */
export const defaultAccessor = {
	type: (column) => column.type || "text",
	value: (column, row) => row[column.key] ?? null,
	text: (column, row) => (row[column.key] === null || row[column.key] === undefined ? "" : String(row[column.key])),
}

export const emptyView = () => ({ filters: {}, sorts: [] })

const collator = new Intl.Collator("en", { numeric: true, sensitivity: "base" })

function isoDate(value) {
	const parts = value === null || value === "" ? null : getDateParts(value)
	return parts ? `${parts.year}-${parts.month}-${parts.day}` : null
}

function numberOf(value) {
	if (value === null || value === undefined || String(value).trim() === "") return null
	const number = Number(value)
	return Number.isFinite(number) ? number : null
}

/** Comparable key of a cell: a number, an ISO date or the shown text; null when blank. */
export function sortKey(column, row, accessor = defaultAccessor) {
	const type = accessor.type(column)
	if (type === "number") return numberOf(accessor.value(column, row))
	if (type === "date") return isoDate(accessor.value(column, row))
	return accessor.text(column, row) || null
}

function inRange(key, low, high) {
	if (key === null) return false
	return (low === null || low === undefined || key >= low) && (high === null || high === undefined || key <= high)
}

export function matchesFilter(column, row, filter, accessor = defaultAccessor) {
	if (filter.values) return filter.values.includes(accessor.text(column, row))
	const key = sortKey(column, row, accessor)
	return "from" in filter || "to" in filter ? inRange(key, filter.from, filter.to) : inRange(key, filter.min, filter.max)
}

function compareKeys(left, right) {
	if (typeof left === "number") return left - right
	return collator.compare(left, right)
}

function compareRows(levels, left, right) {
	for (const { direction, keys } of levels) {
		const [a, b] = [keys.get(left), keys.get(right)]
		if (a === b) continue
		if (a === null) return 1
		if (b === null) return -1
		const order = compareKeys(a, b)
		if (order) return direction === "desc" ? -order : order
	}
	return 0
}

/** Rows passing every filter (AND), sorted by the sort levels with blanks last; the input is left untouched. */
export function applyView(columns, rows, view, accessor = defaultAccessor) {
	const byKey = new Map(columns.map((column) => [column.key, column]))
	const filters = Object.entries(view.filters || {}).filter(([key]) => byKey.has(key))
	const kept = rows.filter((row) => filters.every(([key, filter]) => matchesFilter(byKey.get(key), row, filter, accessor)))
	const levels = (view.sorts || []).filter((level) => byKey.has(level.key)).map((level) => {
		const column = byKey.get(level.key)
		return { direction: level.direction, keys: new Map(kept.map((row) => [row, sortKey(column, row, accessor)])) }
	})
	return levels.length ? kept.sort((left, right) => compareRows(levels, left, right)) : kept
}

/** Distinct shown texts of a column, sorted, with "" (blanks) last. */
export function columnValues(column, rows, accessor = defaultAccessor) {
	const values = [...new Set(rows.map((row) => accessor.text(column, row)))]
	return values.sort((a, b) => (a === "" ? 1 : b === "" ? -1 : collator.compare(a, b)))
}

/** `next` rows in the order of the `shown` rows (matched by `name`); a row not shown before goes right after the row it follows in `next` (a new split balance row lands under its row). Keeps a held view stable while editing. */
export function keepOrder(shown, next) {
	const byName = new Map(next.map((row) => [row.name, row]))
	const result = shown.filter((row) => byName.has(row.name)).map((row) => byName.get(row.name))
	const shownNames = new Set(shown.map((row) => row.name))
	next.forEach((row, index) => {
		if (shownNames.has(row.name)) return
		const after = index ? result.indexOf(next[index - 1]) : -1
		result.splice(index && after < 0 ? result.length : after + 1, 0, row)
	})
	return result
}

const isCompletedRow = (row) => Boolean(row.is_completed)

/** Rows without the completed ones (their T&A's last action is done) unless `show`; `isCompleted` overrides the rule. */
export const hideCompleted = (rows, show, isCompleted = isCompletedRow) => (show ? rows : rows.filter((row) => !isCompleted(row)))
export const completedCount = (rows, isCompleted = isCompletedRow) => rows.filter(isCompleted).length

const isBlank = (value) => value === null || value === undefined || value === ""

function isEmptyFilter(filter) {
	if (!filter) return true
	if (filter.values) return false
	return ["min", "max", "from", "to"].every((key) => isBlank(filter[key]))
}

/** Filters with column `key` set to `filter`, or removed when it is empty. */
export function setFilter(filters, key, filter) {
	const { [key]: _removed, ...rest } = filters
	return isEmptyFilter(filter) ? rest : { ...rest, [key]: filter }
}

export const filterCount = (filters) => Object.keys(filters || {}).length
export const isFilterActive = (filters, key) => Boolean(filters?.[key])

export const setSort = (_sorts, key, direction) => [{ key, direction }]
export const removeSort = (sorts, key) => sorts.filter((level) => level.key !== key)

/** Sorts with `key` as an extra level, or with its existing level's direction changed in place. */
export function addSortLevel(sorts, key, direction) {
	if (!sorts.some((level) => level.key === key)) return [...sorts, { key, direction }]
	return sorts.map((level) => (level.key === key ? { key, direction } : level))
}

/** 1-based sort position and direction of column `key`, or null. */
export function sortLevel(sorts, key) {
	const index = sorts.findIndex((level) => level.key === key)
	return index < 0 ? null : { index: index + 1, direction: sorts[index].direction }
}

const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value)
const numberOrNull = (value) => (typeof value === "number" && Number.isFinite(value) ? value : null)
const dateOrNull = (value) => (typeof value === "string" && isoDate(value) ? isoDate(value) : null)

function parseFilter(filter) {
	if (!isPlainObject(filter)) return null
	if (Array.isArray(filter.values)) return filter.values.length ? { values: filter.values.map(String) } : null
	if ("from" in filter || "to" in filter) return { from: dateOrNull(filter.from), to: dateOrNull(filter.to) }
	if ("min" in filter || "max" in filter) return { min: numberOrNull(filter.min), max: numberOrNull(filter.max) }
	return null
}

/** A saved view with malformed or empty filters and sorts dropped. */
export function parseView(saved) {
	if (!isPlainObject(saved)) return emptyView()
	const filters = Object.entries(isPlainObject(saved.filters) ? saved.filters : {}).reduce(
		(result, [key, filter]) => setFilter(result, key, parseFilter(filter)), {},
	)
	const sorts = (Array.isArray(saved.sorts) ? saved.sorts : [])
		.filter((level) => isPlainObject(level) && typeof level.key === "string")
		.map((level) => ({ key: level.key, direction: level.direction === "desc" ? "desc" : "asc" }))
	return { filters, sorts }
}
