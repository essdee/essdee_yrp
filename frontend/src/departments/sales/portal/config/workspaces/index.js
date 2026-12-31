import { validateWorkspace, withWorkspaceDefaults } from "./defaults"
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

export { validateWorkspace }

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
].map(withWorkspaceDefaults)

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
