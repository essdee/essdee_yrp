import { PORTAL_ROUTE_ACCESS } from "virtual:sales-portal-access"
import { getServerArgs, parseListQuery } from "@/components/list/query"
import { withWorkspaceDefaults } from "@/config/workspaces/defaults"
import { getActiveTab, getVisibleTabs, isListRoute } from "@/config/workspaces/tabs"
import { canAccess } from "@/permissions"
import { translateFusionState } from "@/router/fusion-state"
import { fromSalesRouteName, resolvePortalLocation, SALES_PORTAL_BASE } from "@/router/sales-route-names"
import { evaluatePortalAccess } from "./portalAccessEval.js"
import { ensurePartnerBoot, isPartnerInstalled } from "./portalBoot.js"
import { hasCountPrefetch, hasListPrefetch, seedCountPrefetch, seedListPrefetch } from "./portalListPrefetch.js"
import { syncPartnerSession } from "./portalSession.js"

export { getPermittedPortalCardKeys } from "./portalCards.js"
// Kept as a dynamic import so Vite emits standalone `salesEarlyPrefetch` in `.vite/manifest.json` for web.html.
export const loadEarlySalesPrefetch = () => import("./salesEarlyPrefetch.js")

const WORKSPACE_LOADERS = {
	orders: () => import("@/config/workspaces/orders").then((m) => m.ordersWorkspace),
	"packing-slips": () => import("@/config/workspaces/packing-slips").then((m) => m.packingSlipsWorkspace),
	stock: () => import("@/config/workspaces/stock").then((m) => m.stockWorkspace),
	"distributor-stock": () => import("@/config/workspaces/distributor-stock").then((m) => m.distributorStockWorkspace),
	"return-goods": () => import("@/config/workspaces/return-goods").then((m) => m.returnGoodsWorkspace),
	agent: () => import("@/config/workspaces/agent").then((m) => m.agentWorkspace),
	"sales-representative": () => import("@/config/workspaces/sales-rep").then((m) => m.salesRepWorkspace),
	accounts: () => import("@/config/workspaces/accounts").then((m) => m.accountsWorkspace),
	supplier: () => import("@/config/workspaces/supplier").then((m) => m.supplierWorkspace),
	masters: () => import("@/config/workspaces/masters").then((m) => m.mastersWorkspace),
	scheme: () => import("@/config/workspaces/scheme").then((m) => m.schemeWorkspace),
	merchandiser: () => import("@/config/workspaces/merchandiser").then((m) => m.merchandiserWorkspace),
	audit: () => import("@/config/workspaces/audit").then((m) => m.auditWorkspace),
	"fabric-bills": () => import("@/config/workspaces/fabric-bills").then((m) => m.fabricBillsWorkspace),
}

const loadedWorkspaces = new Map()

async function loadWorkspaceConfig(workspaceKey) {
	if (!workspaceKey) return null
	if (loadedWorkspaces.has(workspaceKey)) return loadedWorkspaces.get(workspaceKey)
	const loader = WORKSPACE_LOADERS[workspaceKey]
	if (!loader) return null
	const raw = await loader()
	const resolved = withWorkspaceDefaults(raw)
	loadedWorkspaces.set(workspaceKey, resolved)
	return resolved
}

function normalizePath(path) {
	if (typeof path !== "string") return ""
	const trimmed = path.replace(/\/+$/, "")
	return trimmed.startsWith("/") ? trimmed : `/${trimmed}`
}

function toPartnerPath(recordPath) {
	const normalized = normalizePath(recordPath)
	if (normalized === SALES_PORTAL_BASE) return "/"
	if (normalized.startsWith(`${SALES_PORTAL_BASE}/`)) {
		return normalized.slice(SALES_PORTAL_BASE.length)
	}
	return normalized
}

function lookupPartnerRouteMeta(record) {
	if (record.name) {
		const partnerName = fromSalesRouteName(record.name)
		if (Object.hasOwn(PORTAL_ROUTE_ACCESS.byName, partnerName)) {
			return { found: true, meta: PORTAL_ROUTE_ACCESS.byName[partnerName] }
		}
	}
	if (typeof record.path === "string" && record.path) {
		const partnerPath = toPartnerPath(record.path)
		if (Object.hasOwn(PORTAL_ROUTE_ACCESS.byPath, partnerPath)) {
			return { found: true, meta: PORTAL_ROUTE_ACCESS.byPath[partnerPath] }
		}
	}
	return { found: false, meta: null }
}

function materializeMeta(entry) {
	const meta = {}
	if (entry.bare) meta.bare = true
	if (entry.public) meta.public = true
	if (entry.workspaceKey) meta.workspaceKey = entry.workspaceKey
	if (entry.listKey) meta.listKey = entry.listKey
	if (entry.access !== undefined) {
		meta.access = () => evaluatePortalAccess(entry.access)
	}
	return meta
}

/** Hydrate access, bare, public, workspaceKey and listKey onto matched /sales portal routes from extracted partner rules.
 * Returns `false` if any non-shell matched salesPortal route has no corresponding partner route (fail closed). */
export function hydrateSalesPortalRoute(location) {
	if (!location) return false
	let sawPortalChild = false
	for (const record of location.matched ?? []) {
		const isShellWrapper = !record.name && normalizePath(record.path) === SALES_PORTAL_BASE
		if (isShellWrapper) continue
		sawPortalChild = true
		const { found, meta } = lookupPartnerRouteMeta(record)
		if (!found) return false
		if (meta) Object.assign(record.meta, materializeMeta(meta))
	}
	const merged = {}
	for (const record of location.matched ?? []) Object.assign(merged, record.meta)
	Object.assign(location.meta, merged)
	return sawPortalChild
}

function attachWorkspaceObjects(location, workspace) {
	if (!location || !workspace) return
	for (const record of location.matched ?? []) {
		if (record.meta?.workspaceKey === workspace.key) {
			record.meta.workspace = workspace
		}
		if (record.meta?.listKey) {
			const tab = workspace.tabs?.find((item) => item.list?.key === record.meta.listKey)
			if (tab?.list) record.meta.list = tab.list
		}
	}
	const merged = {}
	for (const record of location.matched ?? []) Object.assign(merged, record.meta)
	Object.assign(location.meta, merged)
}

function prefetchWorkspaceList(to, workspace) {
	if (!workspace) return
	const visibleTabs = getVisibleTabs(workspace)
	const active = getActiveTab(workspace, to.query?.tab)
	const panelOpen = Boolean(active?.panelQuery?.some((key) => to.query?.[key]))

	if (active?.type === "list" && active.list && !active.list.localState && !panelOpen && isListRoute(to, active.list.key)) {
		const queryOptions = { tabKey: active.fixedTab ? "tab" : "subtab", fixedTab: active.fixedTab ?? "" }
		const parsed = parseListQuery(active.list, to.query, queryOptions)
		const listTab = active.list.tabs.find((item) => item.key === parsed.tab)
		if (listTab && typeof listTab.api === "function") {
			const args = getServerArgs(active.list, parsed, { page: 1, search: "" })
			if (!hasListPrefetch(active.list.key, listTab.key, args)) {
				seedListPrefetch(active.list.key, listTab.key, args, listTab.api(args))
			}
		}
	}

	for (const tab of visibleTabs) {
		if (!tab.preloadCount || tab.key === active?.key) continue
		const countTab = tab.list?.tabs?.find((item) => item.key === tab.fixedTab)
		if (countTab && typeof countTab.count === "function" && !hasCountPrefetch(tab.list.key, tab.fixedTab)) {
			seedCountPrefetch(tab.list.key, tab.fixedTab, countTab.count({ filters: [], limit: 0 }))
		}
	}
}

/** Route guard for `/web/sales/<partner-route>` pages; lazily loaded only on Sales portal navigations. */
export async function guardSalesPortalRoute(to) {
	if (!to.meta?.salesPortal) return undefined
	if (!isPartnerInstalled()) return { path: "/sales", replace: true }

	const matchedKnown = hydrateSalesPortalRoute(to)
	const redirectKnown = !to.redirectedFrom || !to.redirectedFrom.meta?.salesPortal || hydrateSalesPortalRoute(to.redirectedFrom)

	if (!matchedKnown || !redirectKnown) {
		return { name: "sales-access-denied", replace: true }
	}

	if (to.meta.public) return true

	const workspaceKey = to.meta.workspaceKey
	const workspacePromise = workspaceKey ? loadWorkspaceConfig(workspaceKey) : Promise.resolve(null)

	let bootFailed = false
	const [boot, workspace] = await Promise.all([
		ensurePartnerBoot().catch(() => {
			bootFailed = true
			return null
		}),
		workspacePromise,
	])
	if (boot) syncPartnerSession(boot)

	if (workspaceKey && !workspace) {
		return { name: "sales-access-denied", replace: true }
	}
	if (workspace) attachWorkspaceObjects(to, workspace)

	if (bootFailed) {
		// Let SalesPortalShell render its retry state instead of aborting navigation silently.
		return true
	}

	const translated = translateFusionState(to)
	if (translated) return resolvePortalLocation(translated)

	if (to.redirectedFrom && !canAccess(to.redirectedFrom)) {
		return { name: "sales-access-denied", replace: true }
	}
	if (!to.matched?.some((record) => Boolean(record.meta?.access))) {
		return { name: "sales-access-denied", replace: true }
	}
	if (!canAccess(to)) {
		return { name: "sales-access-denied", replace: true }
	}
	prefetchWorkspaceList(to, workspace)
	return true
}
