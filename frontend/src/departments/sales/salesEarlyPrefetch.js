/** Standalone, zero-framework early prefetch script for direct `/web/sales/<portal>` loads.
 * Starts the active list (and preloadCount) GET requests while `essdee.js` and PrimeVue are still
 * downloading/parsing, strictly fail-closed using the exact extracted partner access rules and
 * layout-lock checks. Any HTTP or network failure resolves to `null` so `ListView` falls back to its
 * normal `tab.api(args)` error/CSRF/session handling. */

import { PORTAL_LIST_PREFETCH, PORTAL_ROUTE_ACCESS, PORTAL_WORKSPACES_ACCESS } from "virtual:sales-portal-access"
import { evaluatePortalAccessFromBoot } from "./portalAccessEvalCore.js"

const PREFETCH_TTL_MS = 15_000
const GLOBAL_SLOT = "__salesPortalEarlyPrefetch"

const WORKSPACE_TO_CARD_KEY = {
	orders: "orders",
	"packing-slips": "packing_slips",
	stock: "stock",
	"distributor-stock": "distributor_stock",
	"return-goods": "return_goods",
	agent: "agent",
	"sales-representative": "sales_representative",
	accounts: "accounts",
	supplier: "supplier",
	masters: "masters",
	scheme: "scheme",
	merchandiser: "merchandiser",
	audit: "audit",
	"fabric-bills": "fabric_bills",
}

function getStore(win) {
	if (!win[GLOBAL_SLOT]) win[GLOBAL_SLOT] = { list: new Map(), count: new Map(), writeSeq: 0, navId: 0 }
	const store = win[GLOBAL_SLOT]
	if (typeof store.writeSeq !== "number") store.writeSeq = 0
	if (typeof store.navId !== "number") store.navId = 0
	return store
}

function toBootState(raw) {
	return {
		policy: Array.isArray(raw.policy) ? raw.policy : [],
		reports: Array.isArray(raw.reports) ? raw.reports : [],
		permissions: raw.permissions && typeof raw.permissions === "object" ? raw.permissions : {},
		isInternal: Boolean(raw.is_internal),
		canOpenRelay: Boolean(raw.can_open_relay),
	}
}

function isAllowedByLayoutLock(workspaceKey, webBoot) {
	const uiConfig = webBoot?.ui_config
	const meta = uiConfig?.meta
	if (meta?.render_mode !== "Registered Experience") return true

	const cardKey = WORKSPACE_TO_CARD_KEY[workspaceKey]
	if (!cardKey) return false
	const cardId = `sales:${cardKey}`

	if (meta.experience_key === "workspace") {
		const sections = uiConfig.config?.experience_props?.workspace?.sections
		return Array.isArray(sections) && sections.some((s) => Array.isArray(s.cards) && s.cards.includes(cardId))
	}
	if (meta.experience_key !== "sales") return false

	const override = uiConfig.department_workspaces?.sales
	if (override && override.layout === meta.department_layout) {
		return Array.isArray(override.sections) && override.sections.some((s) => Array.isArray(s.cards) && s.cards.includes(cardId))
	}
	const workspaces = uiConfig.config?.experience_props?.workspaces
	if (Array.isArray(workspaces)) return workspaces.includes(cardKey)
	return true
}

function fetchFrappeGet(method, args, csrfToken, fetchFn) {
	const params = new URLSearchParams()
	for (const [key, value] of Object.entries(args)) {
		if (value === undefined || value === null) continue
		params.set(key, typeof value === "object" ? JSON.stringify(value) : String(value))
	}
	const url = `/api/method/${method}?${params.toString()}`
	const headers = { Accept: "application/json", "X-Frappe-CSRF-Token": csrfToken || "" }
	return fetchFn(url, { method: "GET", headers })
		.then((res) => (res.ok ? res.json().catch(() => null) : null))
		.then((body) => (body && Object.prototype.hasOwnProperty.call(body, "message") ? body.message : null))
		.catch(() => null)
}

export function runEarlySalesPrefetch({
	win = globalThis.window,
	fetchFn = globalThis.fetch,
} = {}) {
	if (!win || typeof fetchFn !== "function") return false

	const webBoot = win.frappe?.boot
	const rawPartnerBoot = win.partnerBoot
	if (!webBoot?.partner_installed) return false
	if (!rawPartnerBoot || rawPartnerBoot.is_guest || !rawPartnerBoot.user || rawPartnerBoot.user === "Guest") return false

	const pathname = String(win.location?.pathname || "").replace(/\/+$/, "")
	if (!pathname.startsWith("/web/sales/")) return false
	const partnerPath = pathname.slice("/web/sales".length) || "/"

	const routeMeta = Object.prototype.hasOwnProperty.call(PORTAL_ROUTE_ACCESS.byPath, partnerPath)
		? PORTAL_ROUTE_ACCESS.byPath[partnerPath]
		: null
	if (!routeMeta || routeMeta.public || !routeMeta.workspaceKey || routeMeta.listKey || routeMeta.access === undefined) return false

	const workspaceKey = routeMeta.workspaceKey
	if (!isAllowedByLayoutLock(workspaceKey, webBoot)) return false

	const bootState = toBootState(rawPartnerBoot)
	if (!evaluatePortalAccessFromBoot(routeMeta.access, bootState, PORTAL_WORKSPACES_ACCESS)) return false

	// Skip early prefetch if URL carries filter/sort/limit/panel params so `parseListQuery` remains sole parser for complex queries.
	const searchParams = new URLSearchParams(win.location?.search || "")
	for (const key of searchParams.keys()) {
		if (key !== "tab") return false
	}

	const tabs = PORTAL_LIST_PREFETCH[workspaceKey]
	if (!Array.isArray(tabs) || !tabs.length) return false

	const visibleTabs = tabs.filter((tab) => evaluatePortalAccessFromBoot(tab.access, bootState, PORTAL_WORKSPACES_ACCESS))
	if (!visibleTabs.length) return false

	const requestedTab = searchParams.get("tab")
	const isDefaultTab = (tab) => tab.default === true || (Boolean(tab.default) && evaluatePortalAccessFromBoot(tab.default, bootState, PORTAL_WORKSPACES_ACCESS))
	const active = visibleTabs.find((tab) => tab.key === requestedTab) ?? visibleTabs.find(isDefaultTab) ?? visibleTabs[0]
	if (!active) return false

	const csrfToken = rawPartnerBoot.csrf_token || win.csrf_token || win.frappe?.csrf_token || ""
	const store = getStore(win)
	const expiresAt = Date.now() + PREFETCH_TTL_MS
	const navId = store.navId
	const writeSeq = store.writeSeq
	let started = false

	if (active.type === "list" && active.method && active.listKey && active.tabKey) {
		const args = {
			filters: [],
			order_by: active.sort,
			start: 0,
			page_length: active.unpaged ? 0 : active.pageLength,
		}
		if (active.serverSearch) args.search = ""
		const key = `${active.listKey}:${active.tabKey}:${JSON.stringify(args)}`
		if (!store.list.has(key)) {
			const promise = fetchFrappeGet(active.method, args, csrfToken, fetchFn)
			store.list.set(key, { promise, expiresAt, navId, writeSeq })
			started = true
		}
	}

	for (const tab of visibleTabs) {
		if (!tab.preloadCount || tab.key === active.key) continue
		const { listKey, tabKey, method } = tab.preloadCount
		const key = `${listKey}:${tabKey}`
		if (!store.count.has(key)) {
			const promise = fetchFrappeGet(method, { filters: [], limit: 0 }, csrfToken, fetchFn)
			store.count.set(key, { promise, expiresAt, navId, writeSeq })
			started = true
		}
	}

	return started
}

if (typeof globalThis.window !== "undefined" && !globalThis.__VITEST__) {
	runEarlySalesPrefetch()
}
