import { parseFilters, serializeFilters, toFrappeFilters } from "./filters"

export const PAGE_LENGTHS = [20, 100, 200]
const RESERVED_KEYS = new Set(["tab", "subtab", "sort", "limit"])

export function getDefaultTab(config) {
	return (config.tabs.find((tab) => tab.default) ?? config.tabs[0]).key
}

export function getPageLengths(config) {
	return config.pageLengths ?? PAGE_LENGTHS
}

export function isSortable(config, fieldname) {
	return config.columns.some((column) => column.fieldname === fieldname && column.sortable)
}

function parseSort(config, value) {
	const [fieldname, order] = String(value ?? "").split(":")
	const isKnown = isSortable(config, fieldname) || fieldname === config.sort.fieldname
	if (isKnown && ["asc", "desc"].includes(order)) return { fieldname, order }
	return { ...config.sort }
}

function parseTab(config, value, fixedTab) {
	if (fixedTab) return fixedTab
	return config.tabs.some((item) => item.key === value) ? value : getDefaultTab(config)
}

/** List state from the URL. An embedded list reads its own tab from `tabKey`, or is pinned to `fixedTab`. */
export function parseListQuery(config, query = {}, { tabKey = "tab", fixedTab = "" } = {}) {
	const pageLengths = getPageLengths(config)
	const limit = Number(query.limit)
	return {
		tab: parseTab(config, query[tabKey], fixedTab),
		filters: parseFilters(config.filters, query),
		sort: parseSort(config, query.sort),
		pageLength: pageLengths.includes(limit) ? limit : pageLengths[0],
	}
}

export function toListQuery(config, state, { tabKey = "tab", fixedTab = "" } = {}) {
	const query = {}
	if (!fixedTab && state.tab !== getDefaultTab(config)) query[tabKey] = state.tab
	Object.assign(query, serializeFilters(config.filters, state.filters))
	const { fieldname, order } = state.sort
	if (fieldname !== config.sort.fieldname || order !== config.sort.order)
		query.sort = `${fieldname}:${order}`
	if (state.pageLength !== getPageLengths(config)[0]) query.limit = String(state.pageLength)
	return query
}

/** Filters avoid the reserved query keys; a list tab reads through its backend list API and that API's count twin. */
export function validateListConfig(config) {
	for (const tab of config.tabs ?? []) {
		if (typeof tab.api !== "function" || typeof tab.count !== "function")
			throw new Error(`${config.doctype}: tab "${tab.key}" needs a list API and its count twin`)
	}
	for (const filter of config.filters) {
		if (RESERVED_KEYS.has(filter.fieldname))
			throw new Error(`${config.doctype}: filter "${filter.fieldname}" uses a reserved query key`)
	}
	return config
}

/** Arguments for a server list API: public filters, optional server search, sort and the page window. */
export function getServerArgs(config, state, { page = 1, search = "" } = {}) {
	const unpaged = isUnpaged(config, state.tab)
	return {
		filters: toFrappeFilters(config, state.filters),
		...(config.serverSearch ? { search: search.trim() } : {}),
		order_by: `${state.sort.fieldname} ${state.sort.order}`,
		start: unpaged ? 0 : (page - 1) * state.pageLength,
		page_length: unpaged ? 0 : state.pageLength,
	}
}

/** A tab whose API reads the whole list for `page_length` 0 shows every row and no paginator. */
export function isUnpaged(config, tabKey) {
	return Boolean(config.tabs.find((tab) => tab.key === tabKey)?.unpaged)
}
