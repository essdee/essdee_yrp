import { withListDefaults } from "@/config/lists/defaults"
import { supplierPaymentsList } from "@/config/lists/supplier-payments"
import { withReportDefaults } from "@/config/reports/defaults"
import { supplierLedgerReport, supplierOutstandingReport } from "@/config/reports/supplier"

const ledger = withReportDefaults(supplierLedgerReport)
const outstanding = withReportDefaults(supplierOutstandingReport)
const payments = withListDefaults(supplierPaymentsList)

/** Fusion /supplier: Supplier Ledger, Supplier Outstanding and Supplier Payment List. The two reports run on the
 * server; each tab shows only where the site lets the user read its data. */
export const supplierWorkspace = {
	key: "supplier",
	path: "supplier",
	label: "Supplier",
	title: "Supplier",
	subtitle: "Supplier ledger, outstanding balances and payment tracking",
	description: "Supplier balances and payments",
	icon: "truck",
	gate: { policy: "pages.supplier" },
	tabs: [
		{ key: "ledger", label: "Supplier Ledger", type: "report", report: ledger, access: ledger.access, default: true },
		{ key: "outstanding", label: "Supplier Outstanding", type: "report", report: outstanding, access: outstanding.access },
		{ key: "payments", label: "Supplier Payment List", type: "list", list: payments, access: payments.access },
	],
}
