import { defineAsyncComponent } from "vue"
import { withListDefaults } from "@/config/lists/defaults"
import { stockEntriesList } from "@/config/lists/stock-entries"
import { withReportDefaults } from "@/config/reports/defaults"
import { ppoReport } from "@/config/reports/stock"

const page = { policy: "pages.stock" }
const entries = withListDefaults(stockEntriesList)
const ppo = withReportDefaults(ppoReport)
const StockReport = defineAsyncComponent(() => import("@/components/stock/StockReport.vue"))
const reportTab = (key, label, doctype) => ({ key, label, type: "component", component: StockReport, access: [page, { doctype, ptype: "read" }] })

/** Fusion StockView on the current YRP stock ledger: PPO Report first for its roles, Verification for Stock Managers. */
export const stockWorkspace = {
	key: "stock",
	path: "stock",
	label: "Stock",
	frame: { tabSize: "sm", tabInset: "wide", contentInset: "none" },
	title: "Stock",
	subtitle: "Production projection, entries, balances and movement reports",
	description: "Projection, stock and inward",
	icon: "boxes",
	gate: page,
	actions: [{ key: "create", label: "Create stock entry", icon: "plus", to: { name: "stock-entry-new" }, access: { policy: "components.stockActions.create" } }],
	tabs: [
		{ key: "ppo-report", label: "PPO Projection", type: "report", report: ppo, access: [page, ppo.access], default: true },
		{ key: "entries", label: "Stock Entries", type: "list", list: entries, access: entries.access, fixedTab: "all", badge: "records" },
		reportTab("balance", "Item Stock", "YRP Bin"),
		reportTab("inward", "Datewise Inward", "SD YRP FG Stock Entry"),
		reportTab("outward", "Datewise Outward", "SD YRP FG Stock Entry"),
		{
			key: "verification",
			label: "Verification",
			type: "component",
			component: defineAsyncComponent(() => import("@/components/stock/StockVerification.vue")),
			access: [page, { policy: "components.stockActions.verify" }, { doctype: "YRP Bin", ptype: "read" }],
		},
	],
}
