import { shiftToday } from "./dates"

const selected = (values) => `${values.length} selected`

/** Orders > Order Survey Report: the Order Survey report run on the server (Fusion OrderSurveyReport). Nothing runs until Apply or Refresh. */
export const orderSurveyReport = {
	key: "order-survey",
	source: "server",
	layout: "workspace",
	label: "Order Survey Report",
	access: { doctype: "YRP Sales Order", ptype: "report" },
	manualRun: true,
	idleText: "Choose filters and load the report.",
	idleColumns: [
		{ fieldname: "customer", label: "Customer", type: "text", width: 180 },
		{ fieldname: "customer_name", label: "Customer Name", type: "text", width: 220 },
		{ fieldname: "received", label: "Received (Boxes)", type: "float", width: 144 },
		{ fieldname: "invoiced", label: "Invoiced (Boxes)", type: "float", width: 144 },
		{ fieldname: "in_packing", label: "In Packing (Boxes)", type: "float", width: 144 },
		{ fieldname: "packed", label: "Packed (Boxes)", type: "float", width: 144 },
		{ fieldname: "pending", label: "Pending (Boxes)", type: "float", width: 144 },
		{ fieldname: "cancelled", label: "Cancelled (Boxes)", type: "float", width: 144 },
	],
	searchPlaceholder: "Search visible records",
	filterTitle: "Order Survey Filters",
	emptyText: "No survey data found.",
	totalLabel: "TOTAL",
	filters: [
		{
			fieldname: "include_scheme_items",
			label: "Include scheme items",
			type: "check",
			description: "Scheme boxes are not received boxes, so no column counts them.",
		},
		{
			fieldname: "dates",
			label: "Dates",
			type: "date-range",
			rangeLabels: ["Start Date", "End Date"],
			reportFields: ["from_date", "to_date"],
			required: true,
			default: () => [shiftToday({ years: -1 }), shiftToday()],
			resettable: true,
			messages: { from: "Select both start and end dates.", to: "Select both start and end dates.", order: "Start date cannot be after end date." },
		},
		{ fieldname: "sales_partner", label: "Sales Partner", type: "link", doctype: "Sales Partner" },
		{ fieldname: "customer_list", label: "Customers", type: "multi-link", doctype: "Customer", placeholder: "Select customers", format: selected },
		{
			fieldname: "item_list",
			label: "Items",
			type: "multi-link",
			doctype: "Item",
			placeholder: "Select items",
			queryKey: "not_variant",
			format: selected,
		},
		{ fieldname: "itemwise", label: "Show itemwise comparison", type: "check", toolbar: true },
		{
			fieldname: "item_columns",
			label: "Item columns",
			type: "multi-link",
			doctype: "YRP Item Category",
			placeholder: "Item columns",
			queryKey: "category",
			toolbar: true,
			showWhen: (values) => Boolean(values.itemwise),
		},
	],
}
