import { listConfigs } from "@/config/lists"
import { reportConfigs } from "@/config/reports"

const standard = { policy: "components.accountTabs.standard" }
const ledgerRead = { doctype: "GL Entry", ptype: "read" }
const collection = { policy: "components.accountTabs.collectionFollowUp" }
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
		reportTab("sales", "Party-wise Total Sales", reportConfigs["party-wise-total-sales"], [standard], { default: true }),
		reportTab("outstanding", "Party Outstanding", reportConfigs["party-outstanding"], [standard, ledgerRead]),
		{ key: "lr", label: "LR Entry Report", type: "list", list: listConfigs["lr-entries"], access: listConfigs["lr-entries"].access },
		reportTab("collection", "Collection Follow-Up", reportConfigs["collection-follow-up"], [collection, ledgerRead], { preserveHistory: true }),
	],
}
