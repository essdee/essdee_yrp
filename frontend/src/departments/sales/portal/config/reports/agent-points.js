import { defineAsyncComponent } from "vue"
import { shiftToday } from "./dates"

const DATE_MESSAGE = "Select a valid date range."
const viewToggle = defineAsyncComponent(() => import("@/components/agent/PointsViewToggle.vue"))
const overview = () => import("@/components/agent/PointsOverview.vue")

/** Fusion's points filters (AgentPointsTab): the last seven days through today, Agent, then Customer narrowed
 * to it (and, for retailers, Retailer narrowed to the customer). */
const pointsFilters = [
	{
		fieldname: "dates",
		label: "Date",
		type: "date-range",
		rangeLabels: ["From Date", "To Date"],
		reportFields: ["from_date", "to_date"],
		required: true,
		preserveOnClear: true,
		default: () => [shiftToday({ days: -7 }), shiftToday()],
		messages: { from: DATE_MESSAGE, to: DATE_MESSAGE, order: DATE_MESSAGE },
	},
	{ fieldname: "sales_partner", label: "Agent", type: "link", doctype: "Sales Partner", placeholder: "All agents" },
	{
		fieldname: "customer",
		label: "Customer",
		type: "link",
		doctype: "Customer",
		placeholder: "All customers",
		dependsOn: ["sales_partner"],
		linkFilters: (values) => (values.sales_partner ? { default_sales_partner: values.sales_partner } : null),
	},
]

const view = (options) => ({
	fieldname: "view",
	label: "Points view",
	type: "select",
	toolbar: true,
	component: viewToggle,
	options,
	default: options[0].value,
})

/** Agent > Customer: point transactions or customer balances, the cards and the daily chart. */
export const customerPointsReport = {
	key: "customer-points",
	source: "server",
	label: "Customer",
	pointsMode: "customer",
	access: { doctype: "EYP Points Entry", ptype: "report" },
	chart: overview,
	filterTitle: "Customer Points Filters",
	searchPlaceholder: (values) => (values.view === "balance" ? "Search customer balance" : "Search point transactions"),
	emptyText: (values) => (values.view === "balance" ? "No customer balances found" : "No point transactions found"),
	filters: [
		view([
			{ value: "transactions", label: "Transactions", icon: "barChart" },
			{ value: "balance", label: "Balance", icon: "wallet" },
		]),
		...pointsFilters,
	],
}

/** Agent > Retailer: pending and rejected requests by customer (a row opens them) or point transactions. */
export const retailerPointsReport = {
	key: "retailer-points",
	source: "server",
	label: "Retailer",
	pointsMode: "retailer",
	access: { doctype: "EYP Points Entry", ptype: "report" },
	view: () => import("@/components/agent/RetailerPointsView.vue"),
	chart: overview,
	filterTitle: "Retailer Points Filters",
	searchPlaceholder: "Search point transactions",
	emptyText: (values) => (values.view === "transactions" ? "No point transactions found" : "No pending or rejected requests found"),
	rowClick: (values) => values.view !== "transactions",
	filters: [
		view([
			{ value: "summary", label: "Summary", icon: "barChart" },
			{ value: "transactions", label: "Transactions", icon: "list" },
		]),
		...pointsFilters,
		{
			fieldname: "retailer",
			label: "Retailer",
			type: "link",
			doctype: "YRP Retailer",
			placeholder: "All retailers",
			dependsOn: ["sales_partner", "customer"],
			linkFilters: (values) => (values.customer ? { customer: values.customer } : null),
		},
	],
}
