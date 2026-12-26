import { defineAsyncComponent } from "vue"

export const distributorStockWorkspace = {
	key: "distributor-stock", path: "distributor-stock", label: "Distributor Stock",
	title: "Distributor Stock", subtitle: "Live stock snapshot", icon: "boxes", tabless: true,
	gate: { policy: "pages.distributorStock" },
	tabs: [{ key: "stock", label: "Stock", type: "component", default: true,
		component: defineAsyncComponent(() => import("@/components/stock/DistributorStock.vue")) }],
}
