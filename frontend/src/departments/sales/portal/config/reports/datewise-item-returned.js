import { searchReportSalesPartners } from "@/api/return-goods"

const STATUSES = ["Draft", "Verified", "Pending For Approval", "Approved", "Rejected", "Processed", "Cancelled"]
const pad = (value) => String(value).padStart(2, "0")
const toInputDate = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

/** Fusion defaults: the last month up to today. */
export function getDefaultPeriod(now = new Date()) {
	const start = new Date(now)
	start.setMonth(start.getMonth() - 1)
	return [toInputDate(start), toInputDate(now)]
}

const searchStatuses = async (text) =>
	STATUSES.filter((status) => status.toLowerCase().includes(String(text ?? "").toLowerCase())).map((value) => ({ value, description: "" }))

const access = [{ policy: "components.returnGoodsActions.datewiseReport" }, { doctype: "EYP Return Goods", ptype: "report" }]

/** Shared with the drill-down: the entries' filters (legacy _build_rg_report_filters). */
const returnedFilters = [
	{
		fieldname: "period",
		label: "Period",
		type: "date-range",
		rangeLabels: ["Start Date", "End Date"],
		reportFields: ["from_date", "to_date"],
		allowReversedRange: true,
		preserveOnClear: true,
		preserveEmptyRange: true,
		default: () => getDefaultPeriod(),
	},
	{ fieldname: "sales_partner", label: "Sales Partners", type: "multi-link", doctype: "Sales Partner", search: searchReportSalesPartners },
	{ fieldname: "customer", label: "Customers", type: "multi-link", doctype: "Customer" },
	{ fieldname: "rg_status", label: "Status", type: "multi-link", doctype: "Return Goods Status", placeholder: "Received (not Draft or Cancelled)", search: searchStatuses },
]

/** Datewise Item Returned drill-down: one item's returned boxes per EYP Return Goods entry. */
export const returnedItemDetailReport = {
	key: "returned-item-detail",
	source: "server",
	label: "Returned Details",
	access,
	searchPlaceholder: "Search returned details",
	emptyText: "No returned items found for the selected filters.",
	filters: [],
	links: {
		return_goods: {
			route: (name) => ({ name: "return-goods-detail", params: { name } }),
			label: (name) => `Open return goods ${name}`,
		},
	},
}

/** EYP Return Goods > Item Report: the Datewise Item Returned report run on the server (Fusion DatewiseItemReturnedReport). */
export const datewiseItemReturnedReport = {
	key: "datewise-item-returned",
	source: "server",
	label: "Datewise Item Returned",
	access,
	searchPlaceholder: "Item or selected field",
	filterTitle: "Returned Item Filters",
	emptyText: "No returned items found for the selected filters.",
	drilldown: {
		report: returnedItemDetailReport,
		rowFilter: "item",
		keepFilters: ["from_date", "to_date", "sales_partner", "customer", "rg_status"],
		title: (row) => `${row.item_name || row.item} — Returned Details`,
	},
	filters: [...returnedFilters, { fieldname: "item", label: "Items", type: "multi-link", doctype: "Item", queryKey: "template" }],
}
