export const MAX_BOTTOM_TABS = 4

export function splitBottomNavigation(items, maxTabs = MAX_BOTTOM_TABS) {
	if (items.length <= maxTabs) return { tabs: items, overflow: [] }
	return { tabs: items.slice(0, maxTabs), overflow: items.slice(maxTabs) }
}

/** A nav item is active on its own path and every page under it (`/audit/inventory/...`, `/orders/X/edit`). */
export function isNavPathActive(currentPath, itemPath) {
	return currentPath === itemPath || currentPath.startsWith(`${itemPath}/`)
}
