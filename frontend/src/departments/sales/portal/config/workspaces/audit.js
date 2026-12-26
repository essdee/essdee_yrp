import { defineAsyncComponent } from "vue"
import { assetMovementsList } from "@/config/lists/asset-movements"
import { assetVerificationsList } from "@/config/lists/asset-verifications"
import { withListDefaults } from "@/config/lists/defaults"
import { fixedAssetsList } from "@/config/lists/fixed-assets"
import { inventoryAuditsList } from "@/config/lists/inventory-audits"
import { processAuditsList } from "@/config/lists/process-audits"

const audits = withListDefaults(inventoryAuditsList)
const processAudits = withListDefaults(processAuditsList)
const assetVerifications = withListDefaults(assetVerificationsList)
const fixedAssets = withListDefaults(fixedAssetsList)
const assetMovements = withListDefaults(assetMovementsList)

const InventoryAuditCreateDialog = () => import("@/components/audit/InventoryAuditCreateDialog.vue")
const ProcessAuditCreateDialog = () => import("@/components/audit/ProcessAuditCreateDialog.vue")
const AuditSettingsDialog = () => import("@/components/audit/AuditSettingsDialog.vue")
const InventoryAuditLocationPage = () => import("@/pages/audit/InventoryAuditLocationPage.vue")
const InventoryAuditReportPage = () => import("@/pages/audit/InventoryAuditReportPage.vue")
const AssetVerificationCreateDialog = () => import("@/components/audit/AssetVerificationCreateDialog.vue")
const FixedAssetFormDialog = () => import("@/components/audit/FixedAssetFormDialog.vue")
const FixedAssetUploadDialog = () => import("@/components/audit/FixedAssetUploadDialog.vue")
const AssetMovementCreateDialog = () => import("@/components/audit/AssetMovementCreateDialog.vue")
const FixedAssetLocationPage = () => import("@/pages/audit/FixedAssetLocationPage.vue")
const AssetVerificationReportPage = () => import("@/pages/audit/AssetVerificationReportPage.vue")

const INVENTORY = { policy: "components.auditTabs.inventory" }
const PROCESS = { doctype: "EYP Process Audit", ptype: "read" }
const PROCESS_CREATE = { doctype: "EYP Process Audit", ptype: "create" }
const FIXED_ASSETS = { policy: "components.auditTabs.fixedAssets" }
const FIXED_ASSETS_CREATE = { policy: "components.fixedAssets.create" }
const FIXED_ASSETS_VERIFY = { policy: "components.fixedAssets.verify" }
const FIXED_ASSETS_TAB = { tab: "fixed-assets" }
const REGISTER_TAB = { tab: "asset-register" }
const TRANSFERS_TAB = { tab: "asset-transfers" }

/** Mobile-first sub-pages for inventory audit checklists/reports and fixed asset verification/reports. */
export const auditPageRoutes = [
	{
		path: "audit/inventory/:name/location/:supplier",
		name: "inventory-audit-location",
		component: InventoryAuditLocationPage,
		meta: { access: INVENTORY },
	},
	{
		path: "audit/inventory/:name/location/:supplier/report",
		name: "inventory-audit-report",
		component: InventoryAuditReportPage,
		meta: { access: INVENTORY },
	},
	{
		path: "audit/fixed-assets/:name/location/:location",
		name: "fixed-asset-location",
		component: FixedAssetLocationPage,
		meta: { access: FIXED_ASSETS_VERIFY },
	},
	{
		path: "audit/fixed-assets/:name/report",
		name: "fixed-asset-report",
		component: AssetVerificationReportPage,
		meta: { access: FIXED_ASSETS_VERIFY },
	},
]

/** Audit workspace: Dashboard, Inventory, Process, Asset Summary, Asset Register, Fixed Assets (Verification), and Asset Transfers (DC / GRN). */
export const auditWorkspace = {
	key: "audit",
	path: "audit",
	label: "Audit",
	title: "Audit",
	subtitle: "Inventory, process and fixed asset audits",
	description: "Inventory audit dashboard, inventory and process audits, fixed asset register, verification and transfers",
	icon: "shieldCheck",
	gate: { policy: "pages.audit" },
	actions: [
		{ key: "create-inventory-audit", tab: "inventory", label: "Create", icon: "plus", to: { name: "audit-inventory-new", query: { tab: "inventory" } }, access: { policy: "routePolicies.auditInventoryCreate" } },
		{ key: "create-process-audit", tab: "process", label: "Create", icon: "plus", to: { name: "audit-process-new", query: { tab: "process" } }, access: PROCESS_CREATE },
		{ key: "create-fixed-asset", tab: "asset-register", label: "New Asset", icon: "plus", to: { name: "audit-asset-register-new", query: REGISTER_TAB }, access: FIXED_ASSETS_CREATE },
		{ key: "upload-fixed-assets", tab: "asset-register", label: "Upload FAR", icon: "upload", variant: "outline", to: { name: "audit-fixed-assets-upload", query: REGISTER_TAB }, access: FIXED_ASSETS_CREATE },
		{ key: "start-asset-verification", tab: "fixed-assets", label: "Start verification", icon: "plus", to: { name: "audit-fixed-assets-new", query: FIXED_ASSETS_TAB }, access: FIXED_ASSETS_CREATE },
		{ key: "create-asset-movement", tab: "asset-transfers", label: "New DC", icon: "plus", to: { name: "audit-asset-transfers-new", query: TRANSFERS_TAB }, access: FIXED_ASSETS_VERIFY },
		{ key: "audit-settings", label: "Settings", icon: "settings", variant: "outline", to: { name: "audit-settings" }, access: { policy: "components.auditActions.settings" } },
	],
	routes: [
		{ path: "inventory/new", name: "audit-inventory-new", component: InventoryAuditCreateDialog, meta: { access: { policy: "routePolicies.auditInventoryCreate" } } },
		{ path: "process/new", name: "audit-process-new", component: ProcessAuditCreateDialog, meta: { access: PROCESS_CREATE } },
		{ path: "asset-register/new", name: "audit-asset-register-new", component: FixedAssetFormDialog, meta: { access: FIXED_ASSETS_CREATE } },
		{ path: "fixed-assets/upload", name: "audit-fixed-assets-upload", component: FixedAssetUploadDialog, meta: { access: FIXED_ASSETS_CREATE } },
		{ path: "fixed-assets/new", name: "audit-fixed-assets-new", component: AssetVerificationCreateDialog, meta: { access: FIXED_ASSETS_CREATE } },
		{ path: "asset-transfers/new", name: "audit-asset-transfers-new", component: AssetMovementCreateDialog, meta: { access: FIXED_ASSETS_VERIFY } },
		{ path: "settings", name: "audit-settings", component: AuditSettingsDialog, meta: { access: { policy: "components.auditActions.settings" } } },
	],
	tabs: [
		{ key: "dashboard", label: "Dashboard", type: "component", component: defineAsyncComponent(() => import("@/components/audit/AuditDashboard.vue")), access: { policy: "pages.audit" }, default: true },
		{ key: "inventory", label: "Inventory", type: "list", list: audits, fixedTab: "all", badge: "records", detailPath: "inventory/:name", access: [{ policy: "pages.audit" }, INVENTORY] },
		{ key: "process", label: "Process", type: "list", list: processAudits, fixedTab: "all", detailPath: "process/:name", access: [{ policy: "pages.audit" }, PROCESS] },
		{ key: "asset-summary", label: "Asset Summary", type: "component", component: defineAsyncComponent(() => import("@/components/audit/FixedAssetSummary.vue")), access: [{ policy: "pages.audit" }, FIXED_ASSETS] },
		{ key: "asset-register", label: "Asset Register", type: "list", list: fixedAssets, fixedTab: "all", detailPath: "asset-register/:name", access: [{ policy: "pages.audit" }, FIXED_ASSETS] },
		{ key: "fixed-assets", label: "Asset Verification", type: "list", list: assetVerifications, fixedTab: "all", detailPath: "fixed-assets/:name", access: [{ policy: "pages.audit" }, FIXED_ASSETS] },
		{ key: "asset-transfers", label: "Asset Transfers", type: "list", list: assetMovements, fixedTab: "all", detailPath: "asset-transfers/:name", access: [{ policy: "pages.audit" }, FIXED_ASSETS] },
	],
}
