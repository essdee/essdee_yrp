import { isDisplayColumn } from "@/utils/item-attributes"
import { formatCurrency, formatDate, formatNumber, parseDateValue } from "@/components/list/format"
import { isEmpty, isShown } from "@/components/list/filters"
import { statusColors } from "@/config/status"

/** Server report columns as list-kit columns (`ListCell`, `formatCell`); hidden ones stay in the engine only.
 * A status column names its `statusColors` group in `options`; `struck` names the hidden flag that strikes a cell. */
export function toViewColumns(columns = []) {
	return columns
		.filter(isDisplayColumn)
		.map((column) => ({
			fieldname: column.fieldname,
			label: column.label,
			type: column.type,
			width: column.width,
			precision: column.precision,
			sortable: column.sortable ?? (column.fieldname !== "idx" && !["index", "status"].includes(column.type) && !column.lines?.length),
			lines: column.lines,
			align: column.align ?? undefined,
			indicator: column.indicator ?? undefined,
			empty: column.empty ?? undefined,
			doctype: column.type === "status" ? undefined : (column.options ?? undefined),
			colors: column.type === "status" ? statusColors[column.options] : undefined,
			customerField: column.customer_field ?? undefined,
			secondaryField: column.secondary_field ?? undefined,
			currencyField: column.currency_field ?? undefined,
			tone: column.tone ?? undefined,
			signed: column.signed || undefined,
			struck: column.struck ? (row) => Boolean(row[column.struck]) : undefined,
		}))
}

const TEXT_TONES = { green: "text-ink-green-3", blue: "text-ink-blue-3", red: "text-ink-red-4" }
export const HEADER_TONES = { green: "table-surface-green", blue: "table-surface-blue", red: "table-surface-red" }

/** Fusion's tinted value columns (actual, exchange, return); signed differences and `sign` toned columns
 * (points) are red below zero, green above. */
export function getCellTone(column, value) {
	if (!column.signed && column.tone !== "sign") return TEXT_TONES[column.tone]
	if (value < 0) return TEXT_TONES.red
	return value > 0 ? TEXT_TONES.green : undefined
}

/** A signed column shows a plus on positive values, as Fusion's differences. */
export function getSignedText(column, value, text) {
	return column.signed && value > 0 ? `+${text}` : text
}

/** UI filter values as the report's filters; a filter's `reportFields` splits a date range into two.
 * Hidden (`showWhen`) and screen-only (`local`) filters are left out. */
export function toReportFilters(filters, values) {
	const result = {}
	for (const filter of filters.filter((item) => !item.local && isShown(item, values))) {
		const value = values[filter.fieldname]
		if (isEmpty(value) && !(filter.keepEmpty && Array.isArray(value))) continue
		if (filter.reportFields) filter.reportFields.forEach((fieldname, index) => value[index] && (result[fieldname] = value[index]))
		else result[filter.reportField ?? filter.fieldname] = filter.type === "check" ? 1 : value
	}
	return result
}

/** Datatable-style column filters that hold text. */
export function getActiveFilters(filters) {
	return Object.fromEntries(Object.entries(filters).filter(([, value]) => String(value ?? "").trim()))
}

/** Header click: ascending, then descending, then back to the report's order. */
export function getNextSort(sort, fieldname) {
	if (sort?.fieldname !== fieldname) return { fieldname, order: "asc" }
	return sort.order === "asc" ? { fieldname, order: "desc" } : null
}

const AGE_UNITS = [
	["day", 86_400],
	["hour", 3_600],
	["minute", 60],
]

/** "Generated 5 minutes ago" for a result generated at `at` (a server datetime), seen at `now` (ms). */
export function getGeneratedText(at, now) {
	const seconds = Math.max(0, Math.floor((now - parseDateValue(at).getTime()) / 1000))
	const [unit, size] = AGE_UNITS.find(([, size]) => seconds >= size) ?? []
	if (!unit) return "Generated just now"
	const count = Math.floor(seconds / size)
	return `Generated ${count} ${unit}${count === 1 ? "" : "s"} ago`
}

/** Fusion's count line: "1 item", "12 items". */
export function getCountText(count, noun) {
	return `${formatNumber(count)} ${noun}${count === 1 ? "" : "s"}`
}

/** A drill-down's filters: the clicked row's value plus the parent run's filters it keeps. */
export function getDrilldownFilters(drilldown, row, parentFilters) {
	const kept = Object.fromEntries(drilldown.keepFilters.filter((name) => parentFilters[name] !== undefined).map((name) => [name, parentFilters[name]]))
	return { ...kept, [drilldown.rowFilter]: row[drilldown.rowFilter] }
}

/** A summary tile's text as Fusion shows it: currency always (₹0.00 when none), "—" for a missing date or number. */
/** Summary tiles; one with `total_of` shows that column's total over the rows left after search and filters
 * (Fusion Supplier Outstanding's Total Outstanding). */
export function getSummaryTiles(summary = [], totals = {}) {
	return summary.map((tile) => (tile.total_of ? { ...tile, value: totals[tile.total_of] ?? 0 } : tile))
}

export function getTileText(tile) {
	if (tile.type === "currency") return formatCurrency(tile.value)
	if (tile.type === "date") return tile.value ? formatDate(tile.value) : "—"
	if (tile.type === "number") return formatNumber(tile.value)
	return tile.value ?? "—"
}
