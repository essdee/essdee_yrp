import { defineAsyncComponent } from "vue"
import { listConfigs } from "@/config/lists"

/** A Masters list tab behind `components.masterTabs.<masterTab>` (the tab key by default) and the list's own access. */
const listTab = (key, label, list, { masterTab = key, ...extra } = {}) => ({
	key,
	label,
	type: "list",
	list,
	access: [{ policy: `components.masterTabs.${masterTab}` }, list.access],
	...extra,
})

/** Fusion Masters (Customers, Items) plus the owner's standard ERPNext Price Lists and Sales Partners. */
export const mastersWorkspace = {
	key: "masters",
	path: "masters",
	alias: ["master"],
	label: "Masters",
	title: "Masters",
	subtitle: "Customer and item master data",
	description: "Shared business masters",
	icon: "database",
	gate: { policy: "pages.masters" },
	actions: [
		{ key: "new-customer", tab: "customers", label: "New Customer", icon: "plus", to: { name: "customer-new" }, access: { policy: "components.masterActions.createCustomer" } },
		{ key: "new-template", tab: "items", label: "New Item", icon: "plus", to: { name: "template-new" }, access: { policy: "components.masterActions.createItem" } },
		{ key: "new-price-list", tab: "prices", label: "New Price List", icon: "plus", to: { name: "masters", query: { tab: "prices", price_action: "new" } }, access: { policy: "components.masterActions.createPriceList" } },
		{ key: "new-sales-partner", tab: "sales_partners", label: "New Sales Partner", icon: "plus", to: { name: "sales-partner-new" }, access: { policy: "components.masterActions.createSalesPartner" } },
	],
	tabs: [
		listTab("customers", "Customers", listConfigs.customers, { default: true }),
		listTab("items", "Items", listConfigs.products, { countTab: "all", badge: "items" }),
		listTab("prices", "Prices", listConfigs["price-lists"], { panel: defineAsyncComponent(() => import("@/pages/masters/PriceListPage.vue")), panelQuery: ["price_list", "price_action"] }),
		listTab("sales_partners", "Sales Partners", listConfigs["sales-partners"], { masterTab: "salesPartners", detailPath: "sales-partners/:name" }),
	],
}
