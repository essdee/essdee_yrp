import { warehouseFilter } from "./warehouse"
import { shiftToday } from "./dates"

/** Stock > Stock Balance: yrp's YRP Stock Balance, always a prepared report, in Fusion's stock grid. */
export const stockBalanceReport = {
	key: "stock-balance",
	source: "server",
	label: "Stock Balance",
	access: [{ policy: "pages.stock" }, { doctype: "YRP Stock Ledger Entry", ptype: "report" }],
	searchPlaceholder: "Search loaded items",
	filterTitle: "Stock Balance Filters",
	emptyText: "No stock found.",
	/** The totals row sums each item's Balance row. */
	totalLabel: "Balance Total",
	filters: [
		/** The report's own default: one month back to today. */
		{
			fieldname: "period",
			label: "Date",
			type: "date-range",
			rangeLabels: ["From Date", "To Date"],
			reportFields: ["from_date", "to_date"],
			required: true,
			default: () => [shiftToday({ months: -1 }), shiftToday()],
			messages: {
				from: "Both start date and end date are required",
				to: "Both start date and end date are required",
				order: "Start date cannot be after end date",
			},
		},
		warehouseFilter,
		{ fieldname: "parent_item", label: "Item", type: "link", doctype: "Item", placeholder: "All items", queryKey: "template" },
		{ fieldname: "remove_zero_balance_item", label: "Remove zero balance items", chipLabel: "No zero balance", type: "check" },
	],
}

const ppoPeriod = (prefix, label) => ({
	fieldname: `${prefix}_period`,
	label,
	type: "date-range",
	rangeLabels: ["Start", "End"],
	reportFields: [`${prefix}_start_date`, `${prefix}_end_date`],
	required: true,
	messages: {
		from: `Select the ${label} start date.`,
		to: `Select the ${label} end date.`,
		order: `${label} start date cannot be after the end date.`,
	},
})

/** Stock > PPO Report: Fusion's PPO projection matrix for one item (PpoReport): the open and pending PPOs by
 * size, their work in progress and FG inward, each item's stock and sales position, and the PPO and Lot
 * status grid above. Nothing runs until Run Report, as Fusion's filter dialog. */
export const ppoReport = {
	key: "ppo",
	source: "server",
	label: "PPO Projection",
	access: [{ policy: "components.stockTabs.ppoReport" }, { doctype: "YRP Production Order", ptype: "report" }],
	manualRun: true,
	idleText: "Select the report filters",
	chart: () => import("@/components/stock/PpoStatus.vue"),
	actions: () => import("@/components/stock/PpoActions.vue"),
	searchPlaceholder: "Search loaded rows",
	filterTitle: "PPO Projection Filters",
	emptyText: (values) => `No open or pending submitted PPO was found for ${values.item}.`,
	filters: [
		{ fieldname: "item", label: "Item", type: "link", doctype: "Item", placeholder: "Select item", queryKey: "template", required: true },
		ppoPeriod("order", "Order Received"),
		ppoPeriod("dispatch", "Dispatch"),
		ppoPeriod("inward", "FG Stock Entry"),
		{ fieldname: "include_scheme_items", label: "Include scheme items", chipLabel: "Scheme items", type: "check" },
	],
}
