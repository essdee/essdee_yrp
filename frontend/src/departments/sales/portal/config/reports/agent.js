import { shiftToday } from "./dates"

const PERIOD_MESSAGE = "Select valid dates for both periods."
const periodMessages = { from: PERIOD_MESSAGE, to: PERIOD_MESSAGE, order: PERIOD_MESSAGE }

const period = (number, years) => ({
	fieldname: `period_${number}`,
	label: `Period ${number}`,
	type: "date-range",
	rangeLabels: [`Period ${number} Start`, `Period ${number} End`],
	reportFields: [`period_${number}_start`, `period_${number}_end`],
	required: true,
	preserveOnClear: true,
	default: () => [shiftToday({ years: -years }), shiftToday({ years: 1 - years })],
	messages: periodMessages,
})

/** The report's value stems with their labels, as its `get_columns`. */
const COMPARISON_METRICS = [
	["period", "Boxes", "float"],
	["actual_sales", "Actual Sales", "currency"],
	["exchange_sales", "Exchange", "currency"],
	["return_sales", "Return", "currency"],
]

/** Agent > Sales Comparison: boxes and invoice values per customer in two periods (Fusion SalesComparisonTab).
 * Nothing runs until Apply or Refresh; Period 1 is the last year, Period 2 the year before. */
export const salesComparisonReport = {
	key: "sales-comparison",
	source: "server",
	label: "Sales Comparison",
	access: { doctype: "Sales Invoice", ptype: "report" },
	manualRun: true,
	idleText: "Run the comparison to see results",
	idleColumns: [
		{ fieldname: "customer", label: "Customer", type: "text" },
		{ fieldname: "city", label: "City", type: "text" },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "text" },
		...COMPARISON_METRICS.flatMap(([name, label, type]) => [
			{ fieldname: `${name}_1`, label: `Period 1 ${label}`, type },
			{ fieldname: `${name}_2`, label: `Period 2 ${label}`, type },
			{ fieldname: name === "period" ? "difference" : `${name}_difference`, label: `Difference ${label}`, type },
		]),
	],
	searchPlaceholder: "Search loaded rows",
	filterTitle: "Sales Comparison Filters",
	emptyText: "Run the comparison to see results",
	totalLabel: "Grand Total",
	filters: [
		{ fieldname: "itemwise", label: "Show Item Wise Comparison", type: "check", preserveOnClear: true },
		{ fieldname: "group_by", label: "Group By", type: "select", options: ["Customer"], placeholder: "Item", showWhen: (values) => Boolean(values.itemwise), preserveOnClear: true },
		period(1, 1),
		{ fieldname: "include_scheme_items", label: "Include scheme items", type: "check" },
		period(2, 2),
		{ fieldname: "sales_partners", label: "Sales Partners", type: "multi-link", doctype: "Sales Partner", placeholder: "Select Sales Partners" },
		{
			fieldname: "customer",
			label: "Customers",
			type: "multi-link",
			doctype: "Customer",
			placeholder: "Select Customers",
			linkFilters: (values) => (values.sales_partners?.length ? { default_sales_partner: ["in", values.sales_partners] } : null),
		},
		{ fieldname: "item_list", label: "Items", type: "multi-link", doctype: "Item", placeholder: "Select Items", queryKey: "not_variant" },
	],
}

/** The current Indian financial year (April start) and the nine before it, as Fusion's `2025-2026`. */
export function getFinancialYears(today = new Date()) {
	const first = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1
	return Array.from({ length: 10 }, (_, index) => `${first - index}-${first - index + 1}`)
}

/** Agent > Accounts Survey Report: month-wise sales, payments and outstanding for a financial year, with the
 * Opening Balance tile (Fusion AccountsSurveyTab). Nothing runs until Apply or Refresh. */
export const accountsSurveyReport = {
	key: "accounts-survey",
	source: "server",
	label: "Accounts Survey Report",
	access: { doctype: "GL Entry", ptype: "report" },
	manualRun: true,
	showSummary: "below",
	idleText: "Select filters and reload the survey",
	idleColumns: [
		{ fieldname: "month", label: "Month", type: "text", width: 150 },
		{ fieldname: "sales", label: "Total Sales", type: "currency", width: 190 },
		{ fieldname: "payment_received", label: "Total Payment Received", type: "currency", width: 210 },
		{ fieldname: "outstanding_amount", label: "Total Outstanding", type: "currency", width: 190 },
	],
	searchPlaceholder: "Search months",
	filterTitle: "Accounts Survey Filters",
	emptyText: "Select filters and reload the survey",
	totalLabel: "TOTAL",
	filters: [
		{ fieldname: "financial_year", label: "Financial Year", type: "select", options: getFinancialYears(), default: () => getFinancialYears()[0], required: true, preserveOnClear: true },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "link", doctype: "Sales Partner" },
		{
			fieldname: "customer",
			label: "Customers",
			type: "multi-link",
			doctype: "Customer",
			placeholder: "Select Customers",
			linkFilters: (values) => (values.sales_partner ? { default_sales_partner: values.sales_partner } : null),
		},
	],
}
