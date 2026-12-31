import { priceListsApi } from "@/api/masters"
import { statusColors } from "@/config/status"

/** Masters > Prices: Price Lists; a row opens its bulk price grid. */
export const priceListsList = {
	key: "price-lists",
	doctype: "Price List",
	label: "Price Lists",
	singular: "Price List",
	/** The policy carries the native Item Price read; Price List is not in the boot doctype permissions. */
	access: { policy: "components.masterTabs.prices" },
	sort: { fieldname: "creation", order: "desc" },
	tabs: [{ key: "all", label: "All", ...priceListsApi }],
	pageLengths: [50],
	serverSearch: true,
	searchPlaceholder: "Search price lists",
	filterBar: true,
	emptyText: "No price lists found",
	rowRoute: (row) => ({ name: "masters", query: { tab: "prices", price_list: row.name } }),
	columns: [
		{ fieldname: "index", label: "S.No", type: "index", align: "center", width: 70 },
		{ fieldname: "name", label: "Price List", type: "data", width: 320 },
		{ fieldname: "selling", label: "Used For", type: "data", width: 120, format: (_, row) => (row.selling ? "Selling" : "Buying") },
		{ fieldname: "currency", label: "Currency", type: "data", width: 100 },
		{
			fieldname: "enabled",
			label: "Status",
			type: "status",
			width: 110,
			format: (value) => (value ? "Enabled" : "Disabled"),
			colors: statusColors["Price List"],
		},
	],
	card: { title: "name", lines: [{ label: "Currency", fields: ["currency"] }] },
	filters: [
		{ fieldname: "name", label: "Price List", type: "link", doctype: "Price List", placeholder: "Filter price list" },
		{
			fieldname: "enabled",
			label: "Status",
			type: "select",
			options: ["Enabled", "Disabled"],
			default: "Enabled",
			toFilters: (value) => [["enabled", "=", value === "Enabled" ? 1 : 0]],
		},
	],
}
