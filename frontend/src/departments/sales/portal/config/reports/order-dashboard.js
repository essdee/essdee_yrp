import { shiftToday } from "./dates"

export function dashboardDates() {
	return [shiftToday({ days: -7 }), shiftToday()]
}

/** Fusion restores both dates if either endpoint is cleared. */
export function normalizeDashboardFilters(values) {
	return { ...values, dates: values.dates?.every(Boolean) && values.dates.length === 2 ? values.dates : dashboardDates() }
}

/** Orders > Dashboard: the Order Dashboard report run on the server, shown as six tiles (Ordered = the sum of the other five) and Order Flow. */
export const orderDashboardReport = {
	key: "order-dashboard",
	source: "server",
	label: "Dashboard",
	access: { doctype: "YRP Sales Order", ptype: "report" },
	view: () => import("@/components/orders/dashboard/OrderDashboard.vue"),
	filterTitle: "Dashboard filters",
	filters: [
		{
			fieldname: "include_scheme_items",
			label: "Include scheme items",
			type: "check",
			description: "Scheme boxes are not ordered boxes, so no tile counts them.",
		},
		{
			fieldname: "dates",
			label: "Dates",
			type: "date-range",
			rangeLabels: ["From date", "To date"],
			reportFields: ["from_date", "to_date"],
			allowReversedRange: true,
			preserveOnClear: true,
			default: dashboardDates,
		},
		{ fieldname: "sales_partner", label: "Sales partner", type: "link", doctype: "Sales Partner", placeholder: "Select sales partner" },
		{ fieldname: "customer", label: "Customer", type: "link", doctype: "Customer", placeholder: "Select customer" },
	],
}
