import { navigation } from "@/config/navigation"
import { canAccess, canAccessItem } from "@/permissions"
import { translateFusionState } from "@/router/fusion-state"
import { routes as partnerRoutes } from "@/router/routes"
import { fromSalesRouteName, resolvePortalLocation } from "@/router/sales-route-names"
import { useBootStore } from "@/stores/boot"
import { ensurePartnerBoot, isPartnerInstalled } from "./portalBoot.js"
import { SALES_PORTAL_CARD_NAV_KEYS } from "./salesPortalViews.js"

const navByKey = Object.fromEntries(navigation.map((entry) => [entry.name, entry]))

let routeMetaByName = null

function collectRouteMeta(routeList, map) {
	for (const route of routeList) {
		if (route.name && route.meta) map.set(route.name, route.meta)
		if (route.path === "return_goods/credit_note/:name" && route.meta) {
			map.set("return-goods-credit-note-redirect", route.meta)
		}
		if (Array.isArray(route.children)) collectRouteMeta(route.children, map)
	}
}

function getPartnerRouteMeta(name) {
	if (!routeMetaByName) {
		routeMetaByName = new Map()
		collectRouteMeta(partnerRoutes, routeMetaByName)
	}
	return routeMetaByName.get(fromSalesRouteName(name))
}

/** Hydrate `workspace`, `list`, `access`, `bare`, `public` onto matched /sales portal routes from partner's real configs. */
export function hydrateSalesPortalRoute(location) {
	if (!location) return
	for (const record of location.matched ?? []) {
		const partnerMeta = getPartnerRouteMeta(record.name)
		if (!partnerMeta) continue
		Object.assign(record.meta, partnerMeta)
	}
	const merged = {}
	for (const record of location.matched ?? []) Object.assign(merged, record.meta)
	Object.assign(location.meta, merged)
}

/** Route guard for `/web/sales/<partner-route>` pages; lazily loaded only on Sales portal navigations. */
export async function guardSalesPortalRoute(to) {
	if (!to.meta?.salesPortal) return undefined
	if (!isPartnerInstalled()) return { path: "/sales", replace: true }

	hydrateSalesPortalRoute(to)
	if (to.redirectedFrom) hydrateSalesPortalRoute(to.redirectedFrom)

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
		if (navKey === "relay-dashboard") {
			if (useBootStore().canOpenRelay) allowed.add(cardKey)
			continue
		}
		const entry = navByKey[navKey]
		if (entry && canAccessItem(entry)) allowed.add(cardKey)
	}
	return allowed
}
