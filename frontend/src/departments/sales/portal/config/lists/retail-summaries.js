import { retailSummariesApi } from "@/api/retail"
import { SUMMARY_STATUS, filterRetailRows, getRetailExportColumns } from "@/components/detail/retail/retail"
import { statusColors } from "@/config/status"

/** Agent > Retail Order Summary: demand summaries with their attached order count. */
export const retailSummariesList = {
	key: "retail-summaries",
	doctype: "YRP Retail Order Summary",
	label: "Retail Order Summaries",
	singular: "Retail Order Summary",
	sort: { fieldname: "modified", order: "desc" },
	tabs: [{ key: "all", label: "All", ...retailSummariesApi }],
	/** Fusion searches only the loaded page and keeps its original serial numbers. */
	pageLengths: [200],
	countUpperBound: 0,
	localState: true,
	searchRows: filterRetailRows,
	preserveIndex: true,
	searchPlaceholder: "Search loaded records",
	refresh: true,
	export: { title: () => "Retail_Order_Summaries", searched: true },
	filterDrawer: true,
	filterTitle: "Retail Summary Filters",
	columns: [
		{ fieldname: "index", label: "S.No", type: "index", width: 55, mobile: "hidden" },
		{ fieldname: "name", label: "Summary", type: "data", link: true, width: 150 },
		{ fieldname: "creation", label: "Creation", type: "datetime", width: 145 },
		{ fieldname: "from_date", label: "Start Date", type: "date", width: 110 },
		{ fieldname: "to_date", label: "End Date", type: "date", width: 110 },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "data", width: 210 },
		{ fieldname: "customer_name", label: "Customer", type: "customer", customerField: "customer", width: 240 },
		{ fieldname: "orders", label: "Orders", type: "int", width: 90 },
		{ fieldname: "docstatus", label: "Status", type: "status", width: 120, labels: SUMMARY_STATUS, colors: statusColors["YRP Retail Order Summary"] },
	],
	card: {
		title: "name",
		status: "docstatus",
		lines: [
			{ fields: ["creation", "from_date", "to_date"] },
			{ fields: ["customer_name"] },
			{ label: "Sales Partner", fields: ["sales_partner"] },
		],
		footer: { fieldname: "orders", suffix: "orders" },
	},
	filters: [
		{ fieldname: "name", label: "Summary", type: "link", doctype: "YRP Retail Order Summary" },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "link", doctype: "Sales Partner" },
		{ fieldname: "customer", label: "Customer", type: "link", doctype: "Customer" },
		{
			fieldname: "docstatus",
			label: "Status",
			type: "select",
			options: Object.values(SUMMARY_STATUS),
			placeholder: "All",
			toFilters: (value) => [["docstatus", "=", Number(Object.keys(SUMMARY_STATUS).find((key) => SUMMARY_STATUS[key] === value))]],
		},
		{ fieldname: "creation", label: "Date", type: "date-range", allowReversedRange: true, rangeLabels: ["From Date", "To Date"] },
	],
	detail: { component: () => import("@/components/detail/retail/RetailSummaryDetailDialog.vue") },
}

retailSummariesList.export.columns = getRetailExportColumns(retailSummariesList.columns)
