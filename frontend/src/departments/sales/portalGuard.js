import { navigation } from "@/config/navigation"
import { canAccess, canAccessItem } from "@/permissions"
import { translateFusionState } from "@/router/fusion-state"
import { routes as partnerRoutes } from "@/router/routes"
import { fromSalesRouteName, resolvePortalLocation, SALES_PORTAL_BASE } from "@/router/sales-route-names"
import { useBootStore } from "@/stores/boot"
import { ensurePartnerBoot, isPartnerInstalled } from "./portalBoot.js"
import { SALES_PORTAL_CARD_NAV_KEYS } from "./salesPortalViews.js"

const navByKey = Object.fromEntries(navigation.map((entry) => [entry.name, entry]))

let partnerRouteIndex = null

function normalizePath(path) {
	if (typeof path !== "string") return ""
	const trimmed = path.replace(/\/+$/, "")
	return trimmed.startsWith("/") ? trimmed : `/${trimmed}`
}

function joinPartnerPath(parentPath, childPath) {
	if (typeof childPath !== "string") return parentPath
	if (childPath.startsWith("/")) return normalizePath(childPath)
	const base = parentPath === "/" ? "" : parentPath.replace(/\/+$/, "")
	const seg = childPath.replace(/^\/+/, "")
	return normalizePath(seg ? `${base}/${seg}` : base || "/")
}

function collectPartnerRoutes(routeList, index, parentPath = "") {
	for (const route of routeList) {
		const fullPath = joinPartnerPath(parentPath, route.path ?? "")
		const meta = route.meta ?? {}
		if (route.name) index.byName.set(route.name, meta)
		const isShellRoot = route.path === "/" && Array.isArray(route.children)
		if (!isShellRoot && fullPath) {
			index.byPath.set(fullPath, meta)
			const aliases = route.alias ? (Array.isArray(route.alias) ? route.alias : [route.alias]) : []
			for (const alias of aliases) {
				index.byPath.set(joinPartnerPath(parentPath, alias), meta)
			}
		}
		if (Array.isArray(route.children)) collectPartnerRoutes(route.children, index, fullPath)
	}
}

function getPartnerRouteIndex() {
	if (!partnerRouteIndex) {
		partnerRouteIndex = { byName: new Map(), byPath: new Map() }
		collectPartnerRoutes(partnerRoutes, partnerRouteIndex)
	}
	return partnerRouteIndex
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
	const index = getPartnerRouteIndex()
	if (record.name) {
		const partnerName = fromSalesRouteName(record.name)
		if (index.byName.has(partnerName)) return { found: true, meta: index.byName.get(partnerName) }
	}
	if (typeof record.path === "string" && record.path) {
		const partnerPath = toPartnerPath(record.path)
		if (index.byPath.has(partnerPath)) return { found: true, meta: index.byPath.get(partnerPath) }
	}
	return { found: false, meta: null }
}

/** Hydrate `workspace`, `list`, `access`, `bare`, `public` onto matched /sales portal routes from partner's real configs.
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
		if (meta) Object.assign(record.meta, meta)
	}
	const merged = {}
	for (const record of location.matched ?? []) Object.assign(merged, record.meta)
	Object.assign(location.meta, merged)
	return sawPortalChild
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

	try {
		await ensurePartnerBoot()
	} catch {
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
	return true
}

/** Compute the set of permitted partner Sales launcher card keys using the exact partner policy + boot. */
export async function getPermittedPortalCardKeys() {
	if (!isPartnerInstalled()) return new Set()
	const boot = await ensurePartnerBoot()
	if (!boot) return new Set()
	const allowed = new Set()
	for (const [cardKey, navKey] of Object.entries(SALES_PORTAL_CARD_NAV_KEYS)) {
		if (navKey === "relay" || navKey === "relay-dashboard") {
			if (useBootStore().canOpenRelay) allowed.add(cardKey)
			continue
		}
		const entry = navByKey[navKey]
		if (entry && canAccessItem(entry)) allowed.add(cardKey)
	}
	return allowed
}
