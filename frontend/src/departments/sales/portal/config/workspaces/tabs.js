import { canAccessItem } from "@/permissions"

/** A tab's gate: its own `access`, else the gate of the list or report it shows. */
export function getTabAccess(tab) {
	return tab.access ?? tab.list?.access ?? tab.report?.access
}

export function getVisibleTabs(workspace) {
	return workspace.tabs.filter((tab) => canAccessItem({ access: getTabAccess(tab) }))
}

/** The tab named in the URL when visible; otherwise the default visible tab, then the first.
 * `default` is `true` or an access rule, e.g. Pending Orders only for internal users (Fusion landing tab). */
export function getActiveTab(workspace, key) {
	const tabs = getVisibleTabs(workspace)
	const isDefault = (tab) => tab.default === true || (Boolean(tab.default) && canAccessItem({ access: tab.default }))
	return tabs.find((tab) => tab.key === key) ?? tabs.find(isDefault) ?? tabs[0] ?? null
}

/** True when the route shows this list: as its own page, or as the active workspace tab. */
export function isListRoute(route, listKey) {
	if (route.meta.list?.key === listKey && !route.meta.workspace) return true
	const workspace = route.meta.workspace
	return Boolean(workspace) && getActiveTab(workspace, route.query.tab)?.list?.key === listKey
}

/** Badge count for a list tab: its pinned list tab's count, shown only when non-zero as in legacy. */
export function getTabCount(tab, counts) {
	const key = tab.fixedTab ?? tab.countTab
	const count = tab.list && key ? counts[tab.list.key]?.[key] : undefined
	return count ? count : undefined
}

/** A shared report group carries only filters offered by both tabs; view-only controls reset on leaving. */
export function getSharedReportFilters(current, next, query) {
	const currentFields = new Set((current?.report?.filters ?? []).map((filter) => filter.fieldname))
	const sharedFields = new Set((next.report?.filters ?? []).map((filter) => filter.fieldname).filter((name) => currentFields.has(name)))
	return Object.fromEntries(Object.entries(query).filter(([name]) => sharedFields.has(name)))
}
