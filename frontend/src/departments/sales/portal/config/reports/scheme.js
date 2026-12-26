import { defineAsyncComponent } from "vue"
import { canIgnoreSchemeItems, getPartnerQuery, hasScheme } from "@/components/scheme/applicable"
import { shiftToday } from "./dates"

const SchemeFilter = defineAsyncComponent(() => import("@/components/scheme/SchemeFilter.vue"))

/** Fusion's checks after Start Date, End Date and Scheme are set: no future end date. */
export const validatePeriod = ([, to], today = shiftToday()) => (to && to > today ? "Future dates are not accepted" : "")

/** Scheme: Fusion SchemeView, the customer-wise scheme report run on the server on Apply or Refresh (Show
 * Report). Sales Partner, Customer and Ignore scheme items appear once a scheme is picked; the UOM switch
 * re-runs a loaded report in Cartons, Units or Boxes. */
export const schemeReport = {
	key: "scheme-customer-wise",
	source: "server",
	label: "Scheme",
	access: [{ policy: "pages.scheme" }, { doctype: "YRP Delivery Note", ptype: "report" }],
	filterTitle: "Scheme Report Filters",
	searchPlaceholder: "Search customer, city or sales partner",
	emptyText: "No scheme data to display",
	idleText: "No scheme data to display",
	idleColumns: [
		{ fieldname: "idx", label: "S.No", type: "int", width: 64, align: "center" },
		{ fieldname: "customer", label: "Customer", type: "text", width: 220 },
		{ fieldname: "city", label: "City", type: "text", width: 140 },
		{ fieldname: "sales_partner", label: "Sales Partner", type: "text", width: 180 },
		{ fieldname: "group", label: "Group", type: "text", width: 150 },
		{ fieldname: "total", label: "Total", type: "float", width: 120 },
	],
	manualRun: true,
	runLabel: "Show Report",
	countNoun: "customer",
	filters: [
		{ fieldname: "uom", label: "UOM", type: "select", toolbar: true, toolbarLabel: true, options: ["Cartons", "Units", "Boxes"], default: "Cartons" },
		{
			fieldname: "period",
			label: "Period",
			type: "date-range",
			rangeLabels: ["Start Date", "End Date"],
			reportFields: ["from_date", "to_date"],
			required: true,
			default: () => [shiftToday({ years: -1 }), shiftToday()],
			messages: { from: "Select Start Date", to: "Select End Date", order: "Start Date cannot be after End Date" },
			validate: (range) => validatePeriod(range),
		},
		{ fieldname: "scheme", label: "Scheme", type: "link", component: SchemeFilter, placeholder: "Select scheme", required: true, messages: { required: "Select Scheme" } },
		{
			fieldname: "sales_partner",
			label: "Sales Partner",
			type: "multi-link",
			doctype: "Sales Partner",
			placeholder: "All applicable partners",
			dependsOn: ["scheme"],
			showWhen: hasScheme,
			getQuery: getPartnerQuery,
		},
		{
			fieldname: "customer",
			label: "Customer",
			type: "multi-link",
			doctype: "Customer",
			placeholder: "All customers",
			dependsOn: ["scheme", "sales_partner"],
			showWhen: hasScheme,
			getQuery: (values) => (values.sales_partner?.length ? { default_sales_partner: ["in", values.sales_partner] } : null),
		},
		{ fieldname: "ignore_scheme_items", label: "Ignore scheme items", chipLabel: "Ignoring scheme items", type: "check", dependsOn: ["scheme"], showWhen: canIgnoreSchemeItems },
	],
}
