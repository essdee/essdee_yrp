import { defineAsyncComponent } from "vue"
import { searchSalesPersons } from "@/api/sales-rep"
import { shiftToday } from "./dates"
import { retailDemandReport } from "./retail-demand"

const visitRead = { doctype: "YRP Visit", ptype: "report" }
const DATE_MESSAGES = { from: "From Date is mandatory", to: "To Date is mandatory", order: "From Date cannot be greater than To Date" }
export const NO_GROUPS = "none"
export const DEFAULT_GROUPS = "sales_partner,customer,sales_person"
const CATEGORY_PREFIX = "category_"

/** Fusion's "Sales Representative Filters" (SalesRepFilters): the last seven days through today and the
 * partner > customer > retailer hierarchy; changing a level clears the levels below it. */
export const salesRepFilters = [
	{
		fieldname: "dates",
		label: "Date",
		type: "date-range",
		rangeLabels: ["From Date", "To Date"],
		reportFields: ["from_date", "to_date"],
		required: true,
		default: () => [shiftToday({ days: -7 }), shiftToday()],
		messages: DATE_MESSAGES,
	},
	{ fieldname: "sales_partner", label: "Sales Partner", type: "link", doctype: "Sales Partner", placeholder: "Search Sales Partner" },
	{
		fieldname: "customer",
		label: "Customer",
		type: "link",
		doctype: "Customer",
		placeholder: "Search Customer",
		dependsOn: ["sales_partner"],
		linkFilters: (values) => (values.sales_partner ? { default_sales_partner: values.sales_partner } : null),
	},
	{
		fieldname: "retailer",
		label: "Retailer",
		type: "link",
		doctype: "YRP Retailer",
		queryKey: "sales_rep",
		placeholder: "Search Retailer",
		dependsOn: ["sales_partner", "customer"],
		linkFilters: (values) => (values.customer ? { customer: values.customer } : null),
	},
	{ fieldname: "sales_person", label: "Sales Person", type: "link", doctype: "Sales Person", placeholder: "Search Sales Person", dependsOn: ["sales_partner", "customer"], search: searchSalesPersons },
]

const groupChips = defineAsyncComponent(() => import("@/components/sales-rep/GroupByChips.vue"))
const viewToggle = defineAsyncComponent(() => import("@/components/sales-rep/ViewToggle.vue"))
export const VISIT_GROUPS = [
	{ value: "sales_partner", label: "Sales Partner" },
	{ value: "customer", label: "Customer" },
	{ value: "sales_person", label: "Sales Person" },
	{ value: "retailer", label: "Retailer" },
	{ value: "order_type", label: "Order Type" },
]

/** frappe.scrub: the server's column name for a category ("Item Type" -> "item_type"). */
export function scrub(text) {
	return text.replaceAll(" ", "_").replaceAll("-", "_").toLowerCase()
}

/** Item-wise "Group by": the context, Item and the categories shown as columns ("Show"). */
export function getItemGroups(values) {
	const categories = (values.item_columns ?? []).map((name) => ({ value: CATEGORY_PREFIX + scrub(name), label: name }))
	return [...VISIT_GROUPS, { value: "item", label: "Item" }, ...categories]
}

/** The item-wise Group by levels still offered: a category removed from "Show" leaves the grouping. */
export function keepItemGroups(value, values) {
	const offered = new Set(getItemGroups(values).map((group) => group.value))
	return value.split(",").filter((key) => offered.has(key)).join(",")
}

/** Sales Representative > Visit Details (Fusion VisitDetailsTab): visits by category, grouped by the chosen
 * levels (Sales Partner > Customer > Sales Person first), or item-wise in size slots. */
export const salesRepVisitsReport = {
	key: "sales-rep-visits",
	source: "server",
	label: "Visit Details",
	access: visitRead,
	view: () => import("@/components/sales-rep/VisitDetailsView.vue"),
	searchPlaceholder: "Search visits",
	filterTitle: "Sales Representative Filters",
	emptyText: "No visit data available. Adjust date range or filters.",
	totalLabel: "Grand Total",
	rowClick: (values) => !values.itemwise && values.group_by === NO_GROUPS,
	filters: [
		...salesRepFilters,
		{ fieldname: "itemwise", label: "View", type: "check", toolbar: true, component: viewToggle },
		{
			fieldname: "group_by",
			label: "Group by",
			type: "chips",
			toolbar: true,
			component: groupChips,
			options: () => VISIT_GROUPS,
			default: DEFAULT_GROUPS,
			clearLabel: "List View",
			toolbarClass: "min-w-0 max-w-full",
			showWhen: (values) => !values.itemwise,
		},
		{
			fieldname: "item_columns",
			label: "Show",
			type: "multi-link",
			doctype: "YRP Item Category",
			placeholder: "Show category columns",
			queryKey: "category",
			toolbar: true,
			showWhen: (values) => Boolean(values.itemwise),
		},
		{
			fieldname: "item_group_by",
			label: "Group by",
			type: "chips",
			toolbar: true,
			component: groupChips,
			options: getItemGroups,
			normalize: keepItemGroups,
			clearLabel: "Clear",
			toolbarClass: "min-w-0 max-w-full",
			showWhen: (values) => Boolean(values.itemwise),
		},
	],
}

/** Sales Representative > Summary and Sales Person (Fusion SalesRepSummary, SalesPersonList): one row per
 * Sales Person, the summary tiles, Visits chart and Category Breakdown of the window. */
export const salesRepPerformanceReport = {
	key: "sales-rep-performance",
	source: "server",
	label: "Sales Person",
	access: visitRead,
	view: () => import("@/components/sales-rep/SalesPersonView.vue"),
	searchPlaceholder: "Search sales person or HRMS ID",
	filterTitle: "Sales Representative Filters",
	emptyText: "No sales person data available.",
	rowClick: () => true,
	filters: salesRepFilters,
}

/** Sales Representative > Retail Summary Allocation: the YRP Retail Summary Allocation report. */
export const retailAllocationReport = {
	...retailDemandReport,
	key: "retail-allocation",
	label: "Retail Summary Allocation",
	access: { doctype: "YRP Retail Order Summary", ptype: "report" },
	searchPlaceholder: "Search retail allocation",
	filterTitle: "Retail Summary Allocation Filters",
	emptyText: "No retail allocation found",
	filters: [...retailDemandReport.filters, { fieldname: "include_drafts", label: "Include Drafts", type: "check" }],
}
