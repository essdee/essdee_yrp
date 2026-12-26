import AppShell from "@/layouts/AppShell.vue"
import { listConfigs, pageLists } from "@/config/lists"
import { CREDIT_NOTE_ACTION } from "@/config/lists/return-goods"
import { getDetailRoutes, workspaces } from "@/config/workspaces"
import { auditPageRoutes } from "@/config/workspaces/audit"
import { useBootStore } from "@/stores/boot"

const ListPage = () => import("@/pages/ListPage.vue")
const WorkspacePage = () => import("@/pages/WorkspacePage.vue")
const OrderEditorPage = () => import("@/pages/orders/OrderEditorPage.vue")
const OrderProcessView = () => import("@/pages/order-process/OrderProcessView.vue")
const PackingSlipEditorPage = () => import("@/pages/packing-slips/PackingSlipEditorPage.vue")
const CartonEditorPage = () => import("@/pages/packing-slips/CartonEditorPage.vue")

/** Fusion NewOrder and EditOrder; `orders/new` outranks the `orders/:name` detail dialog. */
const orderEditorRoutes = [
	{ path: "orders/new", name: "order-new", component: OrderEditorPage, meta: { access: { policy: "routePolicies.orderCreate" } } },
	{ path: "orders/:name/edit", name: "order-edit", component: OrderEditorPage, meta: { access: { policy: "routePolicies.orderEdit" } } },
]

const toCollection = { path: "/accounts", query: { tab: "collection" } }

/** Old Fusion URLs, so saved links and shared links keep working. */
const fusionRedirects = [
	{ path: "stock/new-stock-entry", redirect: { name: "stock-entry-new" } },
	{ path: "stock/new-entry", redirect: { name: "stock-entry-new" } },
	{ path: "stock/new", name: "stock-entry-new", component: () => import("@/components/stock/StockEntryEditor.vue"), meta: { access: { policy: "routePolicies.stockCreate" } } },
	{ path: "orders/new-order", redirect: (to) => ({ name: "order-new", query: to.query }) },
	{ path: "orderedit/:name", redirect: (to) => ({ name: "order-edit", params: to.params, query: to.query }) },
	{ path: "stock/:name", redirect: (to) => ({ path: `/stock/entries/${encodeURIComponent(to.params.name)}`, query: to.query }) },
	{
		path: "return_goods/credit_note/:name",
		meta: { access: { policy: "routePolicies.returnGoodsCreditNote" } },
		redirect: (to) => ({ name: "return-goods-detail", params: to.params, query: { ...to.query, action: CREDIT_NOTE_ACTION } }),
	},
	{ path: "analytics", redirect: toCollection },
	{ path: "analytics/group/:groupId", redirect: toCollection },
	{ path: "analytics/report/:reportId", redirect: toCollection },
]

const CustomerFormPage = () => import("@/pages/masters/CustomerFormPage.vue")
const TemplateFormPage = () => import("@/pages/masters/TemplateFormPage.vue")
const SalesPartnerFormPage = () => import("@/pages/masters/SalesPartnerFormPage.vue")
const policy = (key) => ({ access: { policy: key } })

/** Masters forms and the price grid are pages; `new` outranks the `:name` detail dialogs. */
const masterRoutes = [
	{ path: "masters/prices", name: "price-lists", redirect: { name: "masters", query: { tab: "prices" } } },
	{ path: "masters/schemes", name: "scheme-masters", component: () => import("@/components/masters/schemes/SchemesManager.vue"), meta: policy("components.masterTabs.schemes") },
	{ path: "item-price", name: "item-price", redirect: (to) => ({ name: "masters", query: { tab: "prices", ...(to.params.name ? { price_list: to.params.name } : {}) } }) },
	{ path: "masters/customers/new", name: "customer-new", component: CustomerFormPage, meta: policy("components.masterActions.createCustomer") },
	{ path: "masters/customers/:name/edit", name: "customer-edit", component: CustomerFormPage, meta: policy("components.masterActions.editCustomer") },
	{ path: "masters/items/new", name: "template-new", component: TemplateFormPage, meta: policy("components.masterActions.createItem") },
	{ path: "masters/items/:name/edit", name: "template-edit", component: TemplateFormPage, meta: policy("components.masterActions.manageItem") },
	{ path: "masters/sales-partners/new", name: "sales-partner-new", component: SalesPartnerFormPage, meta: policy("components.masterActions.createSalesPartner") },
	{ path: "masters/sales-partners/:name/edit", name: "sales-partner-edit", component: SalesPartnerFormPage, meta: policy("components.masterActions.editSalesPartner") },
	{ path: "masters/price-lists/new", name: "price-list-new", redirect: { name: "masters", query: { tab: "prices", price_action: "new" } } },
	{ path: "masters/price-lists/:name", name: "price-list", redirect: (to) => ({ name: "masters", query: { tab: "prices", ...(to.params.name ? { price_list: to.params.name } : {}) } }) },
]

const CuttingRatioEditorPage = () => import("@/pages/merchandiser/CuttingRatioEditorPage.vue")

/** Fusion MerchandiserEditorView: new at `merchandiser/new` (and `/crc/new`), edit at `:name/edit`; Fusion's
 * `/merchandiser/:name` and `/merchandiser/crc/:name` remain editor links. */
/** A commission statement is a page; `agents/commission/calculate` stays the workspace's dialog. */
const agentRoutes = [
	{ path: "agents/commission/:name", name: "commission-statement", component: () => import("@/pages/agent/CommissionStatementPage.vue"), meta: policy("components.agentTabs.commission") },
]

const merchandiserRoutes = [
	{ path: "merchandiser/new", alias: "merchandiser/crc/new", name: "merchandiser-new", component: CuttingRatioEditorPage, meta: policy("routePolicies.merchandiserCreate") },
	{ path: "merchandiser/:name/edit", alias: ["merchandiser/crc/:name", "merchandiser/:name"], name: "merchandiser-edit", component: CuttingRatioEditorPage, meta: policy("routePolicies.merchandiserEdit") },
]

const listRoutes = pageLists.map((list) => ({
	path: list.path,
	alias: list.alias ? [list.alias] : [],
	name: list.key,
	component: ListPage,
	meta: { list, access: list.access },
	children: [{ path: ":name", name: list.detailRoute, component: list.detail.component }],
}))

const workspaceRoutes = workspaces.map((workspace) => ({
	path: workspace.path,
	alias: workspace.alias ?? [],
	name: workspace.key,
	component: WorkspacePage,
	meta: { workspace, access: workspace.access },
	// A workspace's own routes (e.g. EYP Return Goods create and edit) outrank its `:name` detail dialogs.
	children: [...(workspace.routes ?? []), ...getDetailRoutes(workspace)],
}))

export const routes = [
	{
		path: "/login",
		name: "login",
		component: () => import("@/pages/LoginPage.vue"),
		meta: { public: true, guestOnly: true },
	},
	{
		path: "/",
		component: AppShell,
		children: [
			{ path: "", name: "home", component: () => import("@/pages/HomePage.vue"), meta: { bare: true } },
			...orderEditorRoutes,
			...fusionRedirects,
			{ path: "access-denied", name: "access-denied", component: () => import("@/pages/AccessDeniedPage.vue"), meta: { bare: true, public: true } },
			{
				path: "whatsapp-dashboard",
				name: "relay-dashboard",
				component: () => import("@/pages/relay/RelayDashboardPage.vue"),
				meta: { access: () => useBootStore().canOpenRelay },
			},
			{ path: "order-process", name: "order-process", component: OrderProcessView, meta: { access: { policy: "pages.orderProcess" } } },
			{
				path: "packing-slips/:name/edit",
				alias: "edit-ps/:name",
				name: "packing-slip-edit",
				component: PackingSlipEditorPage,
				meta: { access: { policy: "routePolicies.packingSlipEdit" } },
			},
			{
				path: "packing-slips/:name/cartons",
				alias: "edit-carton/:name",
				name: "packing-slip-cartons",
				component: CartonEditorPage,
				meta: { access: { policy: "routePolicies.packingSlipCarton" } },
			},
			...masterRoutes,
			...merchandiserRoutes,
			...auditPageRoutes,
			...workspaceRoutes,
			...agentRoutes,
			...listRoutes,
			{
				path: ":pathMatch(.*)*",
				name: "not-found",
				component: () => import("@/pages/NotFoundPage.vue"),
				meta: { bare: true },
			},
		],
	},
]
