import { getLinkTitle } from "@/components/ui/link-search"
import { formatDate } from "./format"

const RANGE_SEPARATOR = ".."
const LIST_SEPARATOR = ","
export const INVALID_DATES = "Invalid Date Filters"

export function isEmpty(value) {
	if (Array.isArray(value)) return value.every(isEmpty)
	if (value && typeof value === "object") return Object.values(value).every(isEmpty)
	return value === undefined || value === null || String(value).trim() === ""
}

/** The filter's default value; a function default is evaluated on every call. */
export function getFilterDefault(filter) {
	return typeof filter.default === "function" ? filter.default() : filter.default
}

export function isDefaultValue(filter, value) {
	const fallback = getFilterDefault(filter)
	return fallback !== undefined && JSON.stringify(fallback) === JSON.stringify(value)
}

/** A comma list, or a JSON array when a name holds a comma itself (desk `in` filter style). */
function parseList(value) {
	let values = value.split(LIST_SEPARATOR)
	if (value.startsWith("[")) {
		try {
			values = JSON.parse(value).map(String)
		} catch {
			// not JSON: read as a comma list
		}
	}
	values = values.map((item) => item.trim()).filter(Boolean)
	return values.length ? values : undefined
}

function serializeList(values) {
	return values.some((item) => item.includes(LIST_SEPARATOR) || item.startsWith("[")) ? JSON.stringify(values) : values.join(LIST_SEPARATOR)
}

export function parseFilterValue(filter, value) {
	if (typeof value !== "string" || !value.trim()) return undefined
	if (filter.keepEmpty && value === "[]") return []
	if (filter.parse) return filter.parse(value)
	if (filter.type === "multi-link") return parseList(value)
	if (filter.type === "check") return value === "1" ? "1" : undefined
	if (filter.type !== "date-range") return value
	const [from = "", to = ""] = value.split(RANGE_SEPARATOR)
	return from || to || filter.preserveEmptyRange ? [from, to] : undefined
}

export function serializeFilterValue(filter, value) {
	if (filter.keepEmpty && Array.isArray(value) && !value.length) return "[]"
	if (filter.serialize) return filter.serialize(value)
	if (filter.type === "multi-link") return serializeList(value)
	return Array.isArray(value) ? value.join(RANGE_SEPARATOR) : String(value).trim()
}

/** Filter values from the URL; a missing key falls back to the filter default. */
export function parseFilters(filters, query) {
	const values = {}
	for (const filter of filters) {
		const value = parseFilterValue(filter, query[filter.fieldname]) ?? getFilterDefault(filter)
		if (value !== undefined) values[filter.fieldname] = value
	}
	return values
}

/** URL entries for the set filters; values equal to their default stay out of the URL. */
export function serializeFilters(filters, values) {
	const query = {}
	for (const filter of filters) {
		const value = values[filter.fieldname]
		const emptyRange = Array.isArray(value) && (filter.keepEmpty || (filter.type === "date-range" && filter.preserveEmptyRange))
		if ((!isEmpty(value) || emptyRange) && !isDefaultValue(filter, value)) query[filter.fieldname] = serializeFilterValue(filter, value)
	}
	return query
}

/** Set filters, not counting values that equal their default. */
export function countActiveFilters(values, filters = []) {
	const byName = Object.fromEntries(filters.map((filter) => [filter.fieldname, filter]))
	return Object.entries(values).filter(([key, value]) => {
		if (isEmpty(value)) return false
		return !byName[key] || !isDefaultValue(byName[key], value)
	}).length
}

function validateRange(filter, [from = "", to = ""] = []) {
	if (filter.required && !from) return filter.messages?.from ?? `Select ${filter.label} start`
	if (filter.required && !to) return filter.messages?.to ?? `Select ${filter.label} end`
	if (from && to && from > to && !filter.allowReversedRange) return filter.messages?.order ?? INVALID_DATES
	return filter.validate?.([from, to]) ?? ""
}

/** The first filter error, using the legacy texts; an empty string when the values are valid. */
export function validateFilters(filters, values) {
	for (const filter of filters) {
		const value = values[filter.fieldname]
		const error = filter.type === "date-range" ? validateRange(filter, value) : ""
		if (error) return error
		if (filter.required && isEmpty(value)) return filter.messages?.required ?? `Select ${filter.label}`
	}
	return ""
}

/** A filter with `showWhen(values)` is shown, and applied, only while that returns true. */
export function isShown(filter, values) {
	return !filter.showWhen || Boolean(filter.showWhen(values))
}

/** Filters whose `dependsOn` names the changed field are cleared with it. */
export function clearDependents(filters, values, changed) {
	const next = { ...values }
	for (const filter of filters) {
		if (filter.dependsOn?.includes(changed)) delete next[filter.fieldname]
	}
	return next
}

/** Values after each filter's `normalize(value, values)`, e.g. a Group by that keeps only offered levels. */
export function normalizeFilters(filters, values) {
	const next = { ...values }
	for (const filter of filters) {
		if (filter.normalize && !isEmpty(next[filter.fieldname])) next[filter.fieldname] = filter.normalize(next[filter.fieldname], next)
	}
	return next
}

function toDateRangeFilter(field, [from, to]) {
	if (from && to) return [[field, "between", [from, to]]]
	if (from) return [[field, ">=", from]]
	return [[field, "<=", to]]
}

export function toFilterTriples(filter, value) {
	const field = filter.fieldname
	if (isEmpty(value)) return []
	if (filter.toFilters) return filter.toFilters(value)
	if (filter.type === "date-range") return toDateRangeFilter(field, value)
	if (filter.type === "data") return [[field, "like", `%${value.trim()}%`]]
	if (filter.type === "multi-link") return [[field, "in", value]]
	if (filter.type === "check") return [[field, "=", 1]]
	return [[field, "=", value]]
}

export function toFrappeFilters(config, values) {
	return config.filters.filter((filter) => isShown(filter, values)).flatMap((filter) => toFilterTriples(filter, values[filter.fieldname]))
}

function getChipValue(filter, value) {
	if (filter.format) return filter.format(value)
	if (filter.type === "date-range") return value.map((date) => formatDate(date) || "…").join(" -> ")
	if (filter.type === "multi-link") return value.join(", ")
	if (filter.type === "check") return "Yes"
	if (filter.type === "link") return getLinkTitle(filter.doctype, value) ?? String(value)
	return String(value)
}

/** One chip per set filter; a chip holding the default value cannot be removed unless the filter is
 * `resettable` (Fusion's report dates: removing the chip resets them to the default). */
export function getFilterChips(filters, values) {
	return filters
		.filter((filter) => !isEmpty(values[filter.fieldname]))
		.map((filter) => {
			const label = filter.chipLabel ?? filter.label
			const value = getChipValue(filter, values[filter.fieldname])
			return {
				fieldname: filter.fieldname,
				label,
				value,
				text: `${label}: ${value}`,
				removable: Boolean(filter.resettable) || !isDefaultValue(filter, values[filter.fieldname]),
			}
		})
}
