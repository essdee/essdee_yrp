import { withListDefaults } from "@/config/lists/defaults"
import { returnGoodsList } from "@/config/lists/return-goods"
import { datewiseItemReturnedReport } from "@/config/reports/datewise-item-returned"
import { withReportDefaults } from "@/config/reports/defaults"

const goods = withListDefaults(returnGoodsList)
const returned = withReportDefaults(datewiseItemReturnedReport)
const listTab = (tab, extra = {}) => ({ key: tab.key, label: tab.label, type: "list", list: goods, fixedTab: tab.key, badge: "records", detailPath: ":name", ...extra })
const ReturnGoodsFormDialog = () => import("@/components/return-goods/ReturnGoodsFormDialog.vue")

/** Fusion ReturnGoodsListView: one tab per status, the Item Report, and Create. Create and Edit are
 * dialogs over the list on their own routes (Fusion /return_goods/create and /edit/:rg). */
export const returnGoodsWorkspace = {
	key: "return-goods",
	path: "return-goods",
	alias: ["return_goods"],
	label: "Return Goods",
	title: "Return Goods",
	subtitle: goods.description,
	description: "Returns and credit workflow",
	icon: "rotateCcw",
	gate: goods.access,
	actions: [
		{ key: "create", label: "Create", icon: "plus", to: { name: "return-goods-create" }, access: { policy: "components.returnGoodsActions.create" } },
	],
	routes: [
		{ path: "create", name: "return-goods-create", component: ReturnGoodsFormDialog, meta: { access: { policy: "routePolicies.returnGoodsCreate" } } },
		{ path: "edit/:name", name: "return-goods-edit", component: ReturnGoodsFormDialog, meta: { access: { policy: "routePolicies.returnGoodsEdit" } } },
	],
	tabs: [
		...goods.tabs.map((tab) => listTab(tab, { default: tab.default, detailAccess: [{ policy: "routePolicies.returnGoodsDetail" }, ...goods.access] })),
		{ key: "item_report", label: "Item Report", icon: "barChart", type: "report", report: returned, access: returned.access },
	],
}
