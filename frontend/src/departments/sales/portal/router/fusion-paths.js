import { fromSalesRouteName } from "./sales-route-names"

/** Fusion's path for each portal page that moved, by route name, so EYP News Letter targets written for Fusion keep
 * matching. A details dialog that had no URL of its own in Fusion maps to its list page. */
export const FUSION_PATHS = {
	"order-new": "/orders/new-order",
	"order-edit": "/orderedit/:name",
	"packing-slip-edit": "/edit-ps/:name",
	"packing-slip-cartons": "/edit-carton/:name",
	"packing-slips-detail": "/packing-slips",
	"pickup-manifests-detail": "/packing-slips",
	"stock-entries-detail": "/stock/:name",
	"return-goods-create": "/return_goods/create",
	"return-goods-edit": "/return_goods/edit/:name",
	"return-goods-detail": "/return_goods/:name",
	"merchandiser-edit": "/merchandiser/:name",
	"cutting-ratios-detail": "/merchandiser",
	"retail-orders-detail": "/agents",
	"retail-summaries-detail": "/agents",
	"customers-detail": "/masters",
	"customer-new": "/masters",
	"customer-edit": "/masters",
	"products-detail": "/masters",
	"template-new": "/masters",
	"template-edit": "/masters",
}

/** The Fusion path of a resolved route, with its params filled in; a page that did not move keeps its own path. */
export function getFusionPath(route) {
	const name = fromSalesRouteName(route.name)
	const template = FUSION_PATHS[`${String(name)}?tab=${route.query?.tab}`] ?? FUSION_PATHS[name]
	if (!template) {
		const path = String(route.path ?? "")
		return path === "/sales" ? "/" : path.startsWith("/sales/") ? path.slice(6) : path
	}
	return template.replace(/:(\w+)/g, (match, key) => encodeURIComponent(route.params[key]))
}
