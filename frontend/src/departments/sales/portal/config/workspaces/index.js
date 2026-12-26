import { canAccessItem } from "@/permissions"
import { accountsWorkspace } from "./accounts"
import { agentWorkspace } from "./agent"
import { auditWorkspace } from "./audit"
import { mastersWorkspace } from "./masters"
import { merchandiserWorkspace } from "./merchandiser"
import { ordersWorkspace } from "./orders"
import { packingSlipsWorkspace } from "./packing-slips"
import { returnGoodsWorkspace } from "./return-goods"
import { salesRepWorkspace } from "./sales-rep"
import { schemeWorkspace } from "./scheme"
import { stockWorkspace } from "./stock"
import { distributorStockWorkspace } from "./distributor-stock"
import { fabricBillsWorkspace } from "./fabric-bills"
import { supplierWorkspace } from "./supplier"
import { getVisibleTabs } from "./tabs"

const TAB_TYPES = { list: "list", report: "report", component: "component" }

/** Unique tab keys, and each tab carries the list, report or component its type needs. */
export function validateWorkspace(workspace) {
	const keys = workspace.tabs.map((tab) => tab.key)
	if (new Set(keys).size !== keys.length) throw new Error(`${workspace.key}: duplicate tab keys`)
	for (const tab of workspace.tabs) {
		const field = TAB_TYPES[tab.type]
		if (!field || !tab[field]) throw new Error(`${workspace.key}.${tab.key}: a ${tab.type} tab needs "${field ?? "type"}"`)
	}
	return workspace
}

/** A workspace opens when its own gate passes and at least one tab is visible. */
function withDefaults(workspace) {
	validateWorkspace(workspace)
	const config = { ...workspace }
	config.access = () => canAccessItem({ access: workspace.gate }) && getVisibleTabs(config).length > 0
	return config
}

export const workspaces = [
	ordersWorkspace,
	packingSlipsWorkspace,
	stockWorkspace,
	distributorStockWorkspace,
	returnGoodsWorkspace,
	agentWorkspace,
	salesRepWorkspace,
	accountsWorkspace,
	supplierWorkspace,
	mastersWorkspace,
	schemeWorkspace,
	merchandiserWorkspace,
	auditWorkspace,
	fabricBillsWorkspace,
].map(withDefaults)

/** Child routes for the document dialogs of the workspace's list tabs: `<tab>/:name` unless a tab sets `detailPath`. */
export function getDetailRoutes(workspace) {
	const routes = new Map()
	for (const tab of workspace.tabs) {
		const list = tab.list
		if (!list?.detail || routes.has(list.detailRoute)) continue
		routes.set(list.detailRoute, {
			path: tab.detailPath ?? `${tab.key}/:name`,
			name: list.detailRoute,
			component: list.detail.component,
			meta: { list, access: tab.detailAccess ?? list.access },
		})
	}
	return [...routes.values()]
}
