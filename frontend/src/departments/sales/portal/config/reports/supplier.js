import { financialYearStart, shiftToday } from "./dates"

const ledgerReport = { doctype: "GL Entry", ptype: "report" }
const supplierFilter = { fieldname: "supplier", label: "Supplier", type: "link", doctype: "Supplier", placeholder: "Select supplier" }

/** Supplier > Supplier Ledger: the Supplier Ledger report (ERPNext General Ledger) for one supplier and period
 * (Fusion SupplierLedgerTab). Nothing runs until a supplier is chosen; dates default to this financial year. */
export const supplierLedgerReport = {
	key: "supplier-ledger",
	source: "server",
	layout: "workspace",
	label: "Supplier ledger",
	access: ledgerReport,
	searchPlaceholder: "Search ledger entries",
	filterTitle: "Supplier Ledger Filters",
	emptyText: "No ledger entries found",
	idleText: "No ledger entries found",
	idleColumns: [
		{ fieldname: "posting_date", label: "Date", type: "date", width: 140 },
		{ fieldname: "voucher_type", label: "Voucher Type", type: "text", width: 190 },
		{ fieldname: "voucher_no", label: "Voucher No", type: "text", width: 220 },
		{ fieldname: "debit", label: "Debit", type: "currency", width: 160 },
		{ fieldname: "credit", label: "Credit", type: "currency", width: 160 },
		{ fieldname: "balance", label: "Balance", type: "currency", width: 180 },
	],
	runWhen: (values) => Boolean(values.supplier),
	actions: () => import("@/components/supplier/SupplierLedgerPdfButton.vue"),
	filters: [
		supplierFilter,
		{
			fieldname: "posting_date",
			label: "Date",
			type: "date-range",
			rangeLabels: ["From Date", "End Date"],
			reportFields: ["from_date", "to_date"],
			required: true,
			default: () => [financialYearStart(), shiftToday()],
			messages: { from: "Select From Date", to: "Select End Date", order: "From Date cannot be later than End Date" },
		},
	],
}

/** Supplier > Supplier Outstanding: open payable vouchers with ageing buckets and Fusion's three cards
 * (Fusion SupplierOutstandingTab). Total Outstanding follows the rows left after search. */
export const supplierOutstandingReport = {
	key: "supplier-outstanding",
	source: "server",
	layout: "workspace",
	label: "Supplier outstanding",
	access: ledgerReport,
	searchPlaceholder: "Search outstanding entries",
	filterTitle: "Supplier Outstanding Filters",
	emptyText: "No supplier outstanding found",
	idleText: "No supplier outstanding found",
	idleColumns: [
		{ fieldname: "posting_date", label: "Date", type: "date", width: 130 },
		{ fieldname: "voucher_type", label: "Voucher Type", type: "text", width: 170 },
		{ fieldname: "voucher_no", label: "Voucher No", type: "text", width: 200 },
		{ fieldname: "age", label: "Age", type: "int", width: 100 },
		{ fieldname: "outstanding", label: "Outstanding Amount", type: "currency", width: 190 },
	],
	runWhen: (values) => Boolean(values.supplier),
	showSummary: true,
	filters: [supplierFilter],
}
