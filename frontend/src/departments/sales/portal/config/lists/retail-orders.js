import { retailOrdersApi, searchRetailSalesPeople } from "@/api/retail"
import { RETAIL_STATES, filterRetailRows, getRetailExportColumns, getSalesPersonLabel } from "@/components/detail/retail/retail"
import { statusColors } from "@/config/status"

/** Agent > Retail Order: field-team retail orders with their derived state; cancelled ones only through the Status filter. */
export const retailOrdersList = {
	key: "retail-orders",
	doctype: "YRP Retail Order",
	label: "Retail Orders",
	singular: "Retail Order",
	sort: { fieldname: "modified", order: "desc" },
	tabs: [{ key: "all", label: "All", ...retailOrdersApi }],
	/** Fusion searches only the loaded page and keeps its original serial numbers. */
	pageLengths: [200],
	countUpperBound: 0,
	localState: true,
	searchRows: filterRetailRows,
	preserveIndex: true,
	searchPlaceholder: "Search loaded records",
	refresh: true,
	export: { title: () => "Retail_Orders", searched: true },
	filterDrawer: true,
	filterTitle: "Retail Order Filters",
	columns: [
		{ fieldname: "index", label: "S.No", type: "index", width: 55, mobile: "hidden" },
		{ fieldname: "name", label: "Retail Order", type: "data", link: true, width: 150 },
		{ fieldname: "creation", label: "Creation", type: "datetime", width: 145 },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "data", width: 195 },
		{ fieldname: "customer_name", label: "Customer", type: "customer", customerField: "customer", width: 230 },
		{ fieldname: "retailer_name", label: "Retailer", type: "data", width: 210 },
		{ fieldname: "sales_person_name", label: "Sales Person", type: "data", width: 200, format: (_, row) => getSalesPersonLabel(row) },
		{ fieldname: "order_type", label: "Order Type", type: "data", width: 120 },
		{ fieldname: "state", label: "State", type: "status", width: 170, colors: statusColors["YRP Retail Order"] },
		{
			fieldname: "summary",
			label: "Summary Ref",
			type: "data",
			width: 190,
			route: (row) => ({ name: "retail-summaries-detail", params: { name: row.summary }, query: { tab: "retail_summary" } }),
		},
		{ fieldname: "notes", label: "Comments", type: "data", width: 220 },
	],
	card: {
		title: "name",
		status: "state",
		lines: [
			{ fields: ["creation", "order_type"] },
			{ fields: ["customer_name"] },
			{ fields: ["retailer_name", "sales_partner"], fallback: "No retailer or partner" },
		],
	},
	filters: [
		{ fieldname: "name", label: "Retail Order", type: "link", doctype: "YRP Retail Order" },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "link", doctype: "Sales Partner" },
		{ fieldname: "customer", label: "Customer", type: "link", doctype: "Customer" },
		{ fieldname: "retailer", label: "Retailer", type: "link", doctype: "YRP Retailer" },
		{ fieldname: "sales_person", label: "Sales Person", type: "link", doctype: "Sales Person", search: searchRetailSalesPeople },
		{ fieldname: "order_type", label: "Order Type", type: "select", options: ["Primary", "Secondary"], placeholder: "All" },
		{ fieldname: "state", label: "Status", type: "select", options: RETAIL_STATES, placeholder: "All" },
		{ fieldname: "creation", label: "Date", type: "date-range", allowReversedRange: true, rangeLabels: ["From Date", "To Date"] },
	],
	detail: { component: () => import("@/components/detail/retail/RetailOrderDetailDialog.vue") },
}

retailOrdersList.export.columns = getRetailExportColumns(retailOrdersList.columns)
