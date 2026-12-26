/** Lazy Vue Router routes for all partner Sales portal pages under `/sales/...`.
 * Kept separate from `salesPortalViews.js` so `router/index.js` imports only route modules.
 */

import { CREDIT_NOTE_ACTION } from "./portal/config/lists/return-goods-action.js"

const SalesPortalShell = () => import("./SalesPortalShell.vue")
const WorkspacePage = () => import("./portal/pages/WorkspacePage.vue")
const AccessDeniedPage = () => import("./portal/pages/AccessDeniedPage.vue")
const OrderEditorPage = () => import("./portal/pages/orders/OrderEditorPage.vue")
const OrderProcessView = () => import("./portal/pages/order-process/OrderProcessView.vue")
const PackingSlipEditorPage = () => import("./portal/pages/packing-slips/PackingSlipEditorPage.vue")
const CartonEditorPage = () => import("./portal/pages/packing-slips/CartonEditorPage.vue")
const StockEntryEditor = () => import("./portal/components/stock/StockEntryEditor.vue")
const SchemesManager = () => import("./portal/components/masters/schemes/SchemesManager.vue")
const CustomerFormPage = () => import("./portal/pages/masters/CustomerFormPage.vue")
const TemplateFormPage = () => import("./portal/pages/masters/TemplateFormPage.vue")
const SalesPartnerFormPage = () => import("./portal/pages/masters/SalesPartnerFormPage.vue")
const CommissionStatementPage = () => import("./portal/pages/agent/CommissionStatementPage.vue")
const CuttingRatioEditorPage = () => import("./portal/pages/merchandiser/CuttingRatioEditorPage.vue")
const RelayDashboardPage = () => import("./portal/pages/relay/RelayDashboardPage.vue")

const OrderDetailDialog = () => import("./portal/components/detail/orders/OrderDetailDialog.vue")
const PackingSlipDetailDialog = () => import("./portal/components/packing-slips/PackingSlipDetailDialog.vue")
const PickupManifestDialog = () => import("./portal/components/packing-slips/PickupManifestDialog.vue")
const StockEntryDetailDialog = () => import("./portal/components/stock/StockEntryDetailDialog.vue")
const ReturnGoodsFormDialog = () => import("./portal/components/return-goods/ReturnGoodsFormDialog.vue")
const ReturnGoodsDetailDialog = () => import("./portal/components/return-goods/ReturnGoodsDetailDialog.vue")
const CalculateCommissionDialog = () => import("./portal/components/agent/commission/CalculateCommissionDialog.vue")
const RetailOrderDetailDialog = () => import("./portal/components/detail/retail/RetailOrderDetailDialog.vue")
const RetailSummaryDetailDialog = () => import("./portal/components/detail/retail/RetailSummaryDetailDialog.vue")
const SalesmanProductDialog = () => import("./portal/components/sales-rep/SalesmanProductDialog.vue")
const SalesPersonFormDialog = () => import("./portal/components/sales-rep/SalesPersonFormDialog.vue")
const CustomerDetailDialog = () => import("./portal/components/masters/customers/CustomerDetailDialog.vue")
const TemplateDetailDialog = () => import("./portal/components/masters/templates/TemplateDetailDialog.vue")
const SalesPartnerDetailDialog = () => import("./portal/components/masters/sales-partners/SalesPartnerDetailDialog.vue")
const CrcDetailDialog = () => import("./portal/components/merchandiser/CrcDetailDialog.vue")
const FabricBillFormDialog = () => import("./portal/components/fabric-bills/FabricBillFormDialog.vue")
const FabricBillDetail = () => import("./portal/components/fabric-bills/FabricBillDetail.vue")

const InventoryAuditLocationPage = () => import("./portal/pages/audit/InventoryAuditLocationPage.vue")
const InventoryAuditReportPage = () => import("./portal/pages/audit/InventoryAuditReportPage.vue")
const FixedAssetLocationPage = () => import("./portal/pages/audit/FixedAssetLocationPage.vue")
const AssetVerificationReportPage = () => import("./portal/pages/audit/AssetVerificationReportPage.vue")
const InventoryAuditCreateDialog = () => import("./portal/components/audit/InventoryAuditCreateDialog.vue")
const ProcessAuditCreateDialog = () => import("./portal/components/audit/ProcessAuditCreateDialog.vue")
const FixedAssetFormDialog = () => import("./portal/components/audit/FixedAssetFormDialog.vue")
const FixedAssetUploadDialog = () => import("./portal/components/audit/FixedAssetUploadDialog.vue")
const AssetVerificationCreateDialog = () => import("./portal/components/audit/AssetVerificationCreateDialog.vue")
const AssetMovementCreateDialog = () => import("./portal/components/audit/AssetMovementCreateDialog.vue")
const AuditSettingsDialog = () => import("./portal/components/audit/AuditSettingsDialog.vue")
const InventoryAuditDetailDialog = () => import("./portal/components/audit/InventoryAuditDetailDialog.vue")
const ProcessAuditDetailDialog = () => import("./portal/components/audit/ProcessAuditDetailDialog.vue")
const FixedAssetDetailDialog = () => import("./portal/components/audit/FixedAssetDetailDialog.vue")
const AssetVerificationDetailDialog = () => import("./portal/components/audit/AssetVerificationDetailDialog.vue")
const AssetMovementDetailDialog = () => import("./portal/components/audit/AssetMovementDetailDialog.vue")

const portalMeta = (extra = {}) => ({ salesPortal: true, ...extra })
const toCollection = { path: "/sales/accounts", query: { tab: "collection" } }

function tagPortalRoutes(routes) {
	return routes.map((route) => ({
		...route,
		meta: portalMeta(route.meta),
		...(route.children ? { children: tagPortalRoutes(route.children) } : {}),
	}))
}

const portalChildren = tagPortalRoutes([
	// Orders editors (outrank `orders/:name` detail dialog)
	{ path: "orders/new", name: "sales-order-new", component: OrderEditorPage },
	{ path: "orders/:name/edit", name: "sales-order-edit", component: OrderEditorPage },

	// Legacy Fusion redirects
	{ path: "stock/new-stock-entry", redirect: { name: "sales-stock-entry-new" } },
	{ path: "stock/new-entry", redirect: { name: "sales-stock-entry-new" } },
	{ path: "stock/new", name: "sales-stock-entry-new", component: StockEntryEditor },
	{ path: "orders/new-order", redirect: (to) => ({ name: "sales-order-new", query: to.query }) },
	{ path: "orderedit/:name", redirect: (to) => ({ name: "sales-order-edit", params: to.params, query: to.query }) },
	{ path: "stock/:name", redirect: (to) => ({ path: `/sales/stock/entries/${encodeURIComponent(to.params.name)}`, query: to.query }) },
	{
		path: "return_goods/credit_note/:name",
		name: "sales-return-goods-credit-note-redirect",
		redirect: (to) => ({ name: "sales-return-goods-detail", params: to.params, query: { ...to.query, action: CREDIT_NOTE_ACTION } }),
	},
	{ path: "analytics", redirect: toCollection },
	{ path: "analytics/group/:groupId", redirect: toCollection },
	{ path: "analytics/report/:reportId", redirect: toCollection },

	// Access denied + Relay dashboard + Order Process + Packing Slip editors
	{ path: "access-denied", name: "sales-access-denied", component: AccessDeniedPage, meta: { bare: true, public: true } },
	{ path: "whatsapp-dashboard", name: "sales-relay-dashboard", component: RelayDashboardPage },
	{ path: "order-process", name: "sales-order-process", component: OrderProcessView },
	{ path: "packing-slips/:name/edit", alias: "edit-ps/:name", name: "sales-packing-slip-edit", component: PackingSlipEditorPage },
	{ path: "packing-slips/:name/cartons", alias: "edit-carton/:name", name: "sales-packing-slip-cartons", component: CartonEditorPage },

	// Masters pages (outrank `:name` detail dialogs)
	{ path: "masters/prices", name: "sales-price-lists", redirect: { name: "sales-masters", query: { tab: "prices" } } },
	{ path: "masters/schemes", name: "sales-scheme-masters", component: SchemesManager },
	{ path: "item-price", name: "sales-item-price", redirect: (to) => ({ name: "sales-masters", query: { tab: "prices", ...(to.params.name ? { price_list: to.params.name } : {}) } }) },
	{ path: "masters/customers/new", name: "sales-customer-new", component: CustomerFormPage },
	{ path: "masters/customers/:name/edit", name: "sales-customer-edit", component: CustomerFormPage },
	{ path: "masters/items/new", name: "sales-template-new", component: TemplateFormPage },
	{ path: "masters/items/:name/edit", name: "sales-template-edit", component: TemplateFormPage },
	{ path: "masters/sales-partners/new", name: "sales-sales-partner-new", component: SalesPartnerFormPage },
	{ path: "masters/sales-partners/:name/edit", name: "sales-sales-partner-edit", component: SalesPartnerFormPage },
	{ path: "masters/price-lists/new", name: "sales-price-list-new", redirect: { name: "sales-masters", query: { tab: "prices", price_action: "new" } } },
	{ path: "masters/price-lists/:name", name: "sales-price-list", redirect: (to) => ({ name: "sales-masters", query: { tab: "prices", ...(to.params.name ? { price_list: to.params.name } : {}) } }) },

	// Merchandiser editors
	{ path: "merchandiser/new", alias: "merchandiser/crc/new", name: "sales-merchandiser-new", component: CuttingRatioEditorPage },
	{ path: "merchandiser/:name/edit", alias: ["merchandiser/crc/:name", "merchandiser/:name"], name: "sales-merchandiser-edit", component: CuttingRatioEditorPage },

	// Audit mobile-first sub-pages
	{ path: "audit/inventory/:name/location/:supplier", name: "sales-inventory-audit-location", component: InventoryAuditLocationPage },
	{ path: "audit/inventory/:name/location/:supplier/report", name: "sales-inventory-audit-report", component: InventoryAuditReportPage },
	{ path: "audit/fixed-assets/:name/location/:location", name: "sales-fixed-asset-location", component: FixedAssetLocationPage },
	{ path: "audit/fixed-assets/:name/report", name: "sales-fixed-asset-report", component: AssetVerificationReportPage },

	// Workspaces + their child routes & detail dialogs
	{
		path: "orders",
		name: "sales-orders",
		component: WorkspacePage,
		children: [
			{ path: ":name", name: "sales-orders-detail", component: OrderDetailDialog },
		],
	},
	{
		path: "packing-slips",
		alias: ["packing_slips"],
		name: "sales-packing-slips",
		component: WorkspacePage,
		children: [
			{ path: ":name", name: "sales-packing-slips-detail", component: PackingSlipDetailDialog },
			{ path: "manifest/:name", name: "sales-pickup-manifests-detail", component: PickupManifestDialog },
		],
	},
	{
		path: "stock",
		name: "sales-stock",
		component: WorkspacePage,
		children: [
			{ path: "entries/:name", name: "sales-stock-entries-detail", component: StockEntryDetailDialog },
		],
	},
	{
		path: "distributor-stock",
		name: "sales-distributor-stock",
		component: WorkspacePage,
	},
	{
		path: "return-goods",
		alias: ["return_goods"],
		name: "sales-return-goods",
		component: WorkspacePage,
		children: [
			{ path: "create", name: "sales-return-goods-create", component: ReturnGoodsFormDialog },
			{ path: "edit/:name", name: "sales-return-goods-edit", component: ReturnGoodsFormDialog },
			{ path: ":name", name: "sales-return-goods-detail", component: ReturnGoodsDetailDialog },
		],
	},
	{
		path: "agents",
		alias: ["agent"],
		name: "sales-agent",
		component: WorkspacePage,
		children: [
			{ path: "commission/calculate", name: "sales-commission-calculate", component: CalculateCommissionDialog },
			{ path: "retail_order/:name", name: "sales-retail-orders-detail", component: RetailOrderDetailDialog },
			{ path: "retail_summary/:name", name: "sales-retail-summaries-detail", component: RetailSummaryDetailDialog },
		],
	},
	{
		path: "sales-representative",
		name: "sales-sales-representative",
		component: WorkspacePage,
		children: [
			{ path: "salesman_products/new", name: "sales-salesman-product-new", component: SalesmanProductDialog },
			{ path: "sales-person/new", name: "sales-sales-person-new", component: SalesPersonFormDialog },
			{ path: "sales-person/:name/edit", name: "sales-sales-person-edit", component: SalesPersonFormDialog },
			{ path: "salesman_products/:name", name: "sales-salesman-products-detail", component: SalesmanProductDialog },
		],
	},
	{
		path: "accounts",
		name: "sales-accounts",
		component: WorkspacePage,
	},
	{
		path: "supplier",
		name: "sales-supplier",
		component: WorkspacePage,
	},
	{
		path: "masters",
		alias: ["master"],
		name: "sales-masters",
		component: WorkspacePage,
		children: [
			{ path: "customers/:name", name: "sales-customers-detail", component: CustomerDetailDialog },
			{ path: "items/:name", name: "sales-products-detail", component: TemplateDetailDialog },
			{ path: "sales-partners/:name", name: "sales-sales-partners-detail", component: SalesPartnerDetailDialog },
		],
	},
	{
		path: "scheme",
		name: "sales-scheme",
		component: WorkspacePage,
	},
	{
		path: "merchandiser",
		name: "sales-merchandiser",
		component: WorkspacePage,
		children: [
			{ path: "details/:name", name: "sales-cutting-ratios-detail", component: CrcDetailDialog },
		],
	},
	{
		path: "audit",
		name: "sales-audit",
		component: WorkspacePage,
		children: [
			{ path: "inventory/new", name: "sales-audit-inventory-new", component: InventoryAuditCreateDialog },
			{ path: "process/new", name: "sales-audit-process-new", component: ProcessAuditCreateDialog },
			{ path: "asset-register/new", name: "sales-audit-asset-register-new", component: FixedAssetFormDialog },
			{ path: "fixed-assets/upload", name: "sales-audit-fixed-assets-upload", component: FixedAssetUploadDialog },
			{ path: "fixed-assets/new", name: "sales-audit-fixed-assets-new", component: AssetVerificationCreateDialog },
			{ path: "asset-transfers/new", name: "sales-audit-asset-transfers-new", component: AssetMovementCreateDialog },
			{ path: "settings", name: "sales-audit-settings", component: AuditSettingsDialog },
			{ path: "inventory/:name", name: "sales-inventory-audits-detail", component: InventoryAuditDetailDialog },
			{ path: "process/:name", name: "sales-process-audits-detail", component: ProcessAuditDetailDialog },
			{ path: "asset-register/:name", name: "sales-fixed-assets-detail", component: FixedAssetDetailDialog },
			{ path: "fixed-assets/:name", name: "sales-asset-verifications-detail", component: AssetVerificationDetailDialog },
			{ path: "asset-transfers/:name", name: "sales-asset-transfers-detail", component: AssetMovementDetailDialog },
		],
	},
	{
		path: "fabric-bills",
		name: "sales-fabric-bills",
		component: WorkspacePage,
		children: [
			{ path: "create", name: "sales-fabric-bill-create", component: FabricBillFormDialog },
			{ path: ":name/edit", name: "sales-fabric-bill-edit", component: FabricBillFormDialog },
			{ path: ":name", name: "sales-fabric-bill-detail", component: FabricBillDetail },
		],
	},

	// Agent Commission Statement page (after workspace routes so `commission/calculate` wins)
	{ path: "agents/commission/:name", name: "sales-commission-statement", component: CommissionStatementPage },
])

export const SALES_PORTAL_ROUTES = [
	{
		path: "/sales",
		component: SalesPortalShell,
		meta: portalMeta(),
		children: portalChildren,
	},
]
