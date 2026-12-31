import { useBootStore } from "@/stores/boot"

export function hasPermission({ doctype, ptype = "read" }) {
	return Boolean(useBootStore().permissions[doctype]?.[ptype])
}

/** A Fusion security.json policy key the server evaluated for this user, e.g. "pages.orders". */
export function can(key) {
	return useBootStore().policy.includes(key)
}

/** A portal report key the server lets this user run, e.g. "itemwise-pending". */
export function canRunReport(key) {
	return useBootStore().reports.includes(key)
}

/** `access` is a function, `{ policy }`, `{ report }`, `{ doctype, ptype }`, or an array that must all pass. */
function isAllowed(access) {
	if (access === undefined) return true
	if (Array.isArray(access)) return access.every(isAllowed)
	if (typeof access === "function") return Boolean(access())
	if (access.policy) return can(access.policy)
	if (access.report) return canRunReport(access.report)
	return hasPermission(access)
}

export function canAccess(route) {
	return route.matched.every((record) => isAllowed(record.meta.access))
}

export function canAccessItem(item) {
	return isAllowed(item.access)
}
