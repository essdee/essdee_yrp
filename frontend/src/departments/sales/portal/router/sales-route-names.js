export const SALES_PORTAL_PREFIX = "sales-"
export const SALES_PORTAL_BASE = "/sales"

/** Registry of every unprefixed partner portal route name, seeded statically and extended when building routes. */
export const PORTAL_ROUTE_NAMES = new Set([
	"access-denied",
	"accounts",
	"agent",
	"asset-transfers-detail",
	"asset-verifications-detail",
	"audit",
	"audit-asset-register-new",
	"audit-asset-transfers-new",
	"audit-fixed-assets-new",
	"audit-fixed-assets-upload",
	"audit-inventory-new",
	"audit-process-new",
	"audit-settings",
	"commission-calculate",
	"commission-statement",
	"commission-statements-detail",
	"customer-edit",
	"customer-new",
	"customers-detail",
	"cutting-ratios-detail",
	"distributor-stock",
	"fabric-bill-create",
	"fabric-bill-detail",
	"fabric-bill-edit",
	"fabric-bills",
	"fixed-asset-location",
	"fixed-asset-report",
	"fixed-assets-detail",
	"home",
	"inventory-audit-location",
	"inventory-audit-report",
	"inventory-audits-detail",
	"item-price",
	"masters",
	"merchandiser",
	"merchandiser-edit",
	"merchandiser-new",
	"order-edit",
	"order-new",
	"order-process",
	"orders",
	"orders-detail",
	"packing-slip-cartons",
	"packing-slip-edit",
	"packing-slips",
	"packing-slips-detail",
	"pickup-manifests-detail",
	"price-list",
	"price-list-new",
	"price-lists",
	"process-audits-detail",
	"products-detail",
	"relay-dashboard",
	"retail-orders-detail",
	"retail-summaries-detail",
	"return-goods",
	"return-goods-create",
	"return-goods-credit-note-redirect",
	"return-goods-detail",
	"return-goods-edit",
	"sales-partner-edit",
	"sales-partner-new",
	"sales-partners-detail",
	"sales-person-edit",
	"sales-person-new",
	"sales-representative",
	"salesman-product-new",
	"salesman-products-detail",
	"scheme",
	"scheme-masters",
	"stock",
	"stock-entries-detail",
	"stock-entry-new",
	"supplier",
	"template-edit",
	"template-new",
])

export function registerPortalRouteName(name) {
	if (typeof name === "string" && name) PORTAL_ROUTE_NAMES.add(name)
}

export function toSalesRouteName(name) {
	if (typeof name !== "string" || !name) return name
	if (name === "home") return "sales"
	if (name.startsWith(SALES_PORTAL_PREFIX) && PORTAL_ROUTE_NAMES.has(name.slice(SALES_PORTAL_PREFIX.length))) {
		return name
	}
	return `${SALES_PORTAL_PREFIX}${name}`
}

export function fromSalesRouteName(name) {
	if (typeof name !== "string" || !name) return name
	if (name === "sales") return "home"
	if (name.startsWith(SALES_PORTAL_PREFIX)) {
		const stripped = name.slice(SALES_PORTAL_PREFIX.length)
		if (PORTAL_ROUTE_NAMES.has(stripped)) return stripped
	}
	return name
}

export function resolvePortalPath(path) {
	if (typeof path !== "string" || !path.startsWith("/")) return path
	if (path === "/") return SALES_PORTAL_BASE
	if (path === SALES_PORTAL_BASE || path.startsWith(`${SALES_PORTAL_BASE}/`) || path.startsWith(`${SALES_PORTAL_BASE}?`) || path.startsWith(`${SALES_PORTAL_BASE}#`)) {
		return path
	}
	return `${SALES_PORTAL_BASE}${path}`
}

/** Resolve any partner-relative location (string path or route object with name/path) inside /web/sales. */
export function resolvePortalLocation(to) {
	if (!to) return to
	if (typeof to === "string") return resolvePortalPath(to)
	if (typeof to !== "object") return to
	if (typeof to.name === "string") {
		if (to.name === "home") return { ...to, name: "sales" }
		if (PORTAL_ROUTE_NAMES.has(to.name)) return { ...to, name: toSalesRouteName(to.name) }
		return to
	}
	if (typeof to.path === "string") {
		const nextPath = resolvePortalPath(to.path)
		return nextPath === to.path ? to : { ...to, path: nextPath }
	}
	return to
}

/** Recursively prefix all route names, redirects, and meta in a partner route tree for mounting under `/sales`. */
export function prefixPortalRoutes(routes) {
	return routes.map((route) => {
		const next = { ...route, meta: { ...route.meta, salesPortal: true } }
		if (typeof next.name === "string") {
			registerPortalRouteName(next.name)
			next.name = toSalesRouteName(next.name)
		}
		if (typeof next.redirect === "function") {
			const original = next.redirect
			next.redirect = (to) => resolvePortalLocation(original(to))
		} else if (next.redirect) {
			next.redirect = resolvePortalLocation(next.redirect)
		}
		if (Array.isArray(next.children)) {
			next.children = prefixPortalRoutes(next.children)
		}
		return next
	})
}

/** Router proxy provided to components inside SalesPortalShell so copied partner `router.push/replace/resolve`
 * and `<RouterLink :to="{ name: '...' }">` calls resolve cleanly to `sales-*` routes and `/sales/...` paths
 * without affecting `/web` routes outside the Sales portal. */
export function createPortalRouterProxy(hostRouter) {
	return new Proxy(hostRouter, {
		get(target, prop, receiver) {
			if (prop === "push") return (to) => target.push(resolvePortalLocation(to))
			if (prop === "replace") return (to) => target.replace(resolvePortalLocation(to))
			if (prop === "resolve") return (to, currentLocation) => target.resolve(resolvePortalLocation(to), currentLocation)
			const value = Reflect.get(target, prop, receiver)
			return typeof value === "function" ? value.bind(target) : value
		},
	})
}
