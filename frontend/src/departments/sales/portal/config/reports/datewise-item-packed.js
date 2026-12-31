import { categoryFilter } from "@/components/list/category-filter"
import { formatDatetime } from "@/components/list/format"
import { packedItemDetailReport, packedSlipDetailReport } from "./packed-item-detail"

export const PACKING_SLIP_STATUSES = ["Draft", "Packing Initiated", "Packing Completed", "Invoiced", "Dispatched", "Delivered"]
const pad = (value) => String(value).padStart(2, "0")

/** A Date as a `datetime-local` value (local time, minutes). */
export function toInputDatetime(date) {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** Fusion defaults: end now, start one year back. */
export function getDefaultPeriod(now = new Date()) {
	const start = new Date(now)
	start.setFullYear(start.getFullYear() - 1)
	return [toInputDatetime(start), toInputDatetime(now)]
}

/** Fusion's period checks after both are set and in order: the end may not be in the future. */
export function validatePeriod([, to], now = new Date()) {
	return to && to > toInputDatetime(now) ? "End date and time cannot be in the future" : ""
}

const searchStatuses = async (text) =>
	PACKING_SLIP_STATUSES.filter((status) => status.toLowerCase().includes(String(text ?? "").toLowerCase())).map((value) => ({ value, description: "" }))

/** Shared with the drill-down: the slips' filters (legacy get_datewise_item_packed). */
export const packedFilters = [
	{
		fieldname: "period",
		label: "Period",
		type: "date-range",
		inputType: "datetime-local",
		rangeLabels: ["Start Date & Time", "End Date & Time"],
		reportFields: ["from_date", "to_date"],
		required: true,
		default: () => getDefaultPeriod(),
		messages: { from: "Select a start and end date", to: "Select a start and end date", order: "Start date must be before end date" },
		validate: (value) => validatePeriod(value),
		format: (value) => value.map((date) => formatDatetime(date) || "…").join(" -> "),
	},
	{ fieldname: "include_scheme_items", label: "Include scheme items", type: "check" },
	{ fieldname: "sales_partner", label: "Sales Partner", type: "link", doctype: "Sales Partner" },
	{ fieldname: "customer", label: "Customer", type: "link", doctype: "Customer" },
	{ fieldname: "dispatch_from", label: "Dispatch From", type: "link", doctype: "Warehouse" },
	{
		fieldname: "ps_status",
		label: "Packing Slip Status",
		chipLabel: "Status",
		type: "multi-link",
		doctype: "Packing Slip Status",
		placeholder: "All statuses",
		search: searchStatuses,
	},
	{ fieldname: "order_type", label: "Order Type", type: "select", placeholder: "All", options: ["Primary", "Secondary"] },
]

/** Packing Slips > Datewise Item Packed: the Datewise Item Packed report run on the server (Fusion DatewiseItemPackedReport); nothing runs until Reload or Apply. */
export const datewiseItemPackedReport = {
	key: "datewise-item-packed",
	source: "server",
	label: "Datewise Item Packed",
	access: [{ policy: "pages.packingSlips" }, { doctype: "YRP Delivery Note", ptype: "report" }],
	manualRun: true,
	idleText: "Choose filters and click Reload or Show Report.",
	searchPlaceholder: "Item or selected field",
	filterTitle: "Packed Item Filters",
	emptyText: "No packed items found for the selected filters.",
	drilldown: {
		report: packedItemDetailReport,
		rowFilter: "item",
		keepFilters: ["from_date", "to_date", "include_scheme_items", "sales_partner", "customer", "dispatch_from", "ps_status", "order_type"],
		title: (row) => `${row.item_name || row.item} — Packed Details`,
		modes: [
			{ key: "customer", label: "Customer Wise Packed", filters: {} },
			{ key: "packing", label: "Packing Slip Wise Packed", filters: { by_document: 1 }, report: packedSlipDetailReport },
		],
	},
	filters: [
		...packedFilters,
		{
			fieldname: "item_columns",
			label: "Item Fields",
			type: "multi-link",
			doctype: "YRP Item Category",
			placeholder: "Select columns",
			queryKey: "category",
		},
		categoryFilter,
	],
}
