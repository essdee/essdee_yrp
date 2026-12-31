const CLICK_FILTER_FIELDTYPES = new Set(["Link", "Select", "Data", "Check", "Date"])

/** Whether clicking a cell value filters the list by it; Desk skips the name and numeric columns. */
export function isClickFilterColumn(column, { isStatus = false } = {}) {
	if (!column?.fieldname || column.fieldname === "name") return false
	return isStatus || CLICK_FILTER_FIELDTYPES.has(column.fieldtype)
}

/** The filter value a clicked cell stands for; Check cells match the quick filter's 1/0 values. */
export function clickFilterValue(column, value) {
	return column?.fieldtype === "Check" ? Number(value) : value
}

/** `filters` with any equality filter on the parent field replaced by `fieldname = value`. */
export function replaceEqualityFilter(filters, doctype, fieldname, value) {
	return replaceFieldFilter(filters, doctype, fieldname, value, { doctype, operator: "=" })
}

/** `filters` with any matching filter on `(targetDoctype, fieldname, operator)` replaced. */
export function replaceFieldFilter(filters, listDoctype, fieldname, value, { doctype = listDoctype, operator = "=" } = {}) {
	const targetDoctype = doctype || listDoctype
	const kept = (filters || []).filter((filter) => !isFilterOn(filter, listDoctype, targetDoctype, fieldname, operator))
	const tuple = targetDoctype === listDoctype ? [fieldname, operator, value] : [targetDoctype, fieldname, operator, value]
	return [...kept.map((filter) => [...filter]), tuple]
}

function isFilterOn(filter, listDoctype, targetDoctype, fieldname, operator) {
	const [filterDoctype, field, op] = filter.length >= 4 ? filter : [listDoctype, ...filter]
	return filterDoctype === targetDoctype && field === fieldname && op === operator
}
