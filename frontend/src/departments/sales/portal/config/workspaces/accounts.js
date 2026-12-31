import { withListDefaults } from "@/config/lists/defaults"
import { lrEntriesList } from "@/config/lists/lr-entries"
import { collectionFollowUpReport, partyOutstandingReport, partyWiseTotalSalesReport } from "@/config/reports/accounts"
import { withReportDefaults } from "@/config/reports/defaults"

const standard = { policy: "components.accountTabs.standard" }
const ledgerRead = { doctype: "GL Entry", ptype: "read" }
const collection = { policy: "components.accountTabs.collectionFollowUp" }
const partyWiseTotalSales = withReportDefaults(partyWiseTotalSalesReport)
const partyOutstanding = withReportDefaults(partyOutstandingReport)
const collectionFollowUp = withReportDefaults(collectionFollowUpReport)
const lrEntries = withListDefaults(lrEntriesList)
const reportTab = (key, label, report, gates, extra = {}) => ({ key, label, type: "report", report, access: [...gates, report.access], ...extra })

/** Accounting: Fusion's four tabs. Three are Frappe reports run on the server; LR Entry Report is Fusion's
 * server-paged list. Party Outstanding and
 * Collection Follow-Up also read the ledger (last payment, average payment days). */
export const accountsWorkspace = {
	key: "accounts",
	path: "accounts",
	label: "Accounts",
	frame: { tabSize: "lg", tabInset: "none", contentInset: "lg" },
	title: "Accounting",
	subtitle: "Sales, outstanding balances and logistics reports",
	description: "Outstanding and collections",
	icon: "bank",
	navIcon: "barChart",
	gate: { policy: "pages.accounts" },
	tabs: [
		reportTab("sales", "Party-wise Total Sales", partyWiseTotalSales, [standard], { default: true }),
		reportTab("outstanding", "Party Outstanding", partyOutstanding, [standard, ledgerRead]),
		{ key: "lr", label: "LR Entry Report", type: "list", list: lrEntries, access: lrEntries.access },
		reportTab("collection", "Collection Follow-Up", collectionFollowUp, [collection, ledgerRead], { preserveHistory: true }),
	],
}
