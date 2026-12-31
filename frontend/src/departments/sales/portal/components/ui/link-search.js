import { reactive } from "vue"
import { call } from "@/api/client"
import { useBootStore } from "@/stores/boot"

/** `frappe.ui.form.ControlLink`: input is debounced 500 ms and a search returns 10 rows. */
export const SEARCH_DELAY = 500
export const PAGE_LENGTH = 10

/** Desk drops a dependent filter whose source field is still empty, as a form's Link field does. */
function dropEmpty(filters) {
	if (!filters || Array.isArray(filters)) return filters ?? null
	return Object.fromEntries(Object.entries(filters).filter(([, value]) => value !== undefined && value !== null && value !== ""))
}

/** `ControlLink.set_custom_query` over the partner link API: `getQuery` is filters, `{ filters }`, or a function of
 * the current `values` returning one of those; static `filters` are added on top; `queryKey` names fixed server filters. */
export function getSearchArgs({ doctype, txt = "", queryKey = null, getQuery = null, filters = null, values = {}, excludedValues = [] }) {
	const args = { doctype, txt, page_length: PAGE_LENGTH }
	if (queryKey) args.query_key = queryKey
	const query = typeof getQuery === "function" ? getQuery(values) : getQuery
	if (query) args.filters = dropEmpty(query.filters ?? query)
	if (filters) args.filters = Array.isArray(filters) ? filters : { ...(args.filters ?? {}), ...dropEmpty(filters) }
	if (!args.filters || !Object.keys(args.filters).length) delete args.filters
	if (excludedValues.length) {
		const rows = Array.isArray(args.filters) ? args.filters : Object.entries(args.filters ?? {}).map(([field, value]) =>
			Array.isArray(value) ? [field, ...value] : [field, "=", value])
		args.filters = [...rows, ["name", "not in", [...excludedValues]]]
	}
	return args
}

/** Link search rows as `{ value, label, description }`. */
export function searchLink(args, { signal } = {}) {
	return call("essdee_yrp_partner.api.common.search_link", args, { httpMethod: "GET", signal })
}

/** Link validation with the same search args: the value's real name, or "" if it is missing, filtered out or not
 * readable. A custom `search` checks for an exact match among its own results. */
export async function validateLink(args, value, { search = null, signal } = {}) {
	if (!value) return ""
	if (search) {
		const options = await search(value, { signal })
		return options.some((option) => option.value === value) ? value : ""
	}
	const { txt, page_length, ...rest } = args
	const result = await call("essdee_yrp_partner.api.common.validate_link", { ...rest, value }, { httpMethod: "GET", signal })
	return result?.name ?? ""
}

/** Titles of Link values, as desk's `frappe.utils.link_title` cache: `doctype::name` -> title. */
const titles = reactive(new Map())
const pendingTitles = new Map()

/** Desk `show_title_field_in_link`: the input and chips show the title instead of the name. */
export function hasLinkTitle(doctype) {
	return useBootStore().linkTitleDoctypes.includes(doctype)
}

export function getLinkTitle(doctype, value) {
	return titles.get(`${doctype}::${value}`)
}

export function setLinkTitle(doctype, value, title) {
	if (value && title) titles.set(`${doctype}::${value}`, title)
}

/** The value's title from the server, once per value. */
export async function fetchLinkTitle(doctype, value, { signal } = {}) {
	const cached = getLinkTitle(doctype, value)
	if (cached) return cached
	const key = `${doctype}::${value}`
	if (!signal && pendingTitles.has(key)) return pendingTitles.get(key)
	const request = call("essdee_yrp_partner.api.common.get_link_title", { doctype, value }, { httpMethod: "GET", signal })
		.then((title) => { setLinkTitle(doctype, value, title); return title })
	if (!signal) pendingTitles.set(key, request)
	try { return await request } finally { if (!signal) pendingTitles.delete(key) }
}
