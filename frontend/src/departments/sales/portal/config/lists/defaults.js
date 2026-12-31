import { validateListConfig } from "@/components/list/query"

const cache = new WeakMap()

/** Rows open a detail dialog route only when the list has one; memoized so direct and barrel imports share identity. */
export function withListDefaults(list) {
	if (cache.has(list)) return cache.get(list)
	const detail = list.detail && {
		detailRoute: `${list.key}-detail`,
		rowRoute: (row) => ({ name: `${list.key}-detail`, params: { name: row.name } }),
	}
	const resolved = validateListConfig({ rowKey: "name", access: { doctype: list.doctype, ptype: "read" }, ...detail, ...list })
	cache.set(list, resolved)
	return resolved
}
