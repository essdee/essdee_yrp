import { defineAsyncComponent } from "vue"
import { listConfigs } from "@/config/lists"
import { reportConfigs } from "@/config/reports"

const deliveryNoteRead = { doctype: "YRP Delivery Note", ptype: "read" }
const retailerRead = { doctype: "YRP Retailer", ptype: "read" }
const statementCreate = { doctype: "EYP Commission Statement", ptype: "create" }
const customerPoints = reportConfigs["customer-points"]
const retailerPoints = reportConfigs["retailer-points"]

/** Fusion's Agent page, its tabs in Fusion's order; Retail Order opens first. Fusion's Commitments tab is
 * not mounted there, so it is not here either (its APIs are in `api/agent.py`). Commission is the owner's. */
export const agentWorkspace = {
	key: "agent",
	path: "agents",
	alias: ["agent"],
	label: "Agent",
	frame: { tabSize: "lg", tabInset: "none", contentInset: "lg" },
	title: "Agent",
	subtitle: "Retail activity, points and sales comparisons",
	description: "Partner and agent workspace",
	icon: "users",
	gate: { policy: "pages.agent" },
	actions: [
		{ key: "calculate-commission", tab: "commission", label: "Calculate Commission", icon: "plus", to: { name: "commission-calculate", query: { tab: "commission" } }, access: statementCreate },
	],
	routes: [
		{
			path: "commission/calculate",
			name: "commission-calculate",
			component: () => import("@/components/agent/commission/CalculateCommissionDialog.vue"),
			meta: { access: statementCreate },
		},
	],
	tabs: [
		{
			key: "customer_points",
			label: "Customer",
			type: "report",
			report: customerPoints,
			access: [{ policy: "components.agentTabs.customer" }, customerPoints.access],
		},
		{
			key: "retailer_points",
			label: "Retailer",
			type: "report",
			report: retailerPoints,
			access: [{ policy: "components.agentTabs.retailer" }, retailerPoints.access, retailerRead],
		},
		{
			key: "chat",
			label: "Chat",
			type: "component",
			component: defineAsyncComponent(() => import("@/components/agent/AgentChat.vue")),
			access: [{ policy: "components.agentTabs.chat" }, { doctype: "EYP Customer Retailer Chat", ptype: "read" }],
		},
		{
			key: "retail_order",
			label: "Retail Order",
			type: "list",
			list: listConfigs["retail-orders"],
			access: [{ policy: "components.agentTabs.retailOrder" }, listConfigs["retail-orders"].access],
			default: true,
		},
		{
			key: "retail_summary",
			label: "Retail Order Summary",
			type: "list",
			list: listConfigs["retail-summaries"],
			access: [{ policy: "components.agentTabs.retailSummary" }, listConfigs["retail-summaries"].access],
		},
		{
			key: "comparison",
			label: "Sales Comparison",
			type: "report",
			report: reportConfigs["sales-comparison"],
			access: [{ policy: "components.agentTabs.comparison" }, reportConfigs["sales-comparison"].access, deliveryNoteRead],
		},
		{
			key: "survey",
			label: "Accounts Survey Report",
			type: "report",
			report: reportConfigs["accounts-survey"],
			access: [{ policy: "components.agentTabs.survey" }, reportConfigs["accounts-survey"].access],
		},
		{
			key: "commission",
			label: "Commission",
			type: "list",
			list: listConfigs["commission-statements"],
		},
	],
}
