import { shiftToday } from "./dates"

/** Packing Slips > Daily Carton Count: slips, boxes and cartons of ordinary, exchange and return slips, with totals, per Customer, Sales Partner, Packing Slip or Packing Slip Type. */
export const dailyCartonCountReport = {
	key: "daily-carton-count",
	source: "server",
	label: "Daily Carton Count",
	access: [{ policy: "components.packingSlipTabs.dailyCartons" }, { doctype: "YRP Delivery Note", ptype: "report" }],
	searchPlaceholder: "Search visible records",
	filterTitle: "Daily Carton Count Filters",
	emptyText: "No submitted packing slips for the selected day.",
	totalLabel: "TOTAL",
	filters: [
		{
			fieldname: "dates",
			label: "Dates",
			type: "date-range",
			rangeLabels: ["From Date", "To Date"],
			reportFields: ["from_date", "to_date"],
			required: true,
			default: () => [shiftToday(), shiftToday()],
			resettable: true,
			messages: { from: "Select both dates.", to: "Select both dates.", order: "From date cannot be after to date." },
		},
		{
			fieldname: "group_by",
			label: "Group By",
			type: "select",
			options: ["Customer", "Sales Partner", "Packing Slip", "Packing Slip Type"],
			default: () => "Customer",
			required: true,
			toolbar: true,
			preserveOnClear: true,
		},
	],
}
