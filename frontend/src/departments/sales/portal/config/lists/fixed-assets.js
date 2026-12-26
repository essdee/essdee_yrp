import { downloadFixedAssets, fixedAssetsApi } from "@/api/audit"
import { formatLastVerified } from "@/components/audit/fixed-asset-register"
import { ASSET_CONDITIONS } from "@/components/audit/fixed-assets"
import { statusColors } from "@/config/status"

const CONDITION_COLORS = statusColors["EYP Fixed Asset Condition"]
const STATUS_COLORS = statusColors["EYP Fixed Asset Status"]

/** Audit > Asset Register: every asset of the fixed asset register by code, with its latest verification. Paginated,
 * virtual-scrolled, debounced server-side search, right-side filter drawer, and live over Socket.IO. */
export const fixedAssetsList = {
	key: "fixed-assets",
	serverSearch: true,
	searchDebounceMs: 300,
	doctype: "EYP Fixed Asset",
	label: "Fixed Assets",
	singular: "Fixed Asset",
	access: { policy: "components.auditTabs.fixedAssets" },
	sort: { fieldname: "asset_code", order: "asc" },
	tabs: [{ key: "all", label: "All", ...fixedAssetsApi }],
	pageLengths: [50, 100, 200],
	refresh: true,
	live: true,
	tableOnMobile: false,
	mobileFields: 5,
	filterDrawer: true,
	filterTitle: "Filters",
	searchPlaceholder: "Search code, name, serial, make or location",
	emptyText: "No fixed assets found",
	columns: [
		{ fieldname: "asset_code", label: "Asset Code", type: "data", link: true, sortable: true, width: 185 },
		{ fieldname: "asset_name", label: "Name", type: "data", width: 200 },
		{ fieldname: "asset_status", label: "Status", type: "status", sortable: true, width: 110, colors: STATUS_COLORS },
		{ fieldname: "location", label: "Location", type: "data", sortable: true, width: 170 },
		{ fieldname: "asset_type", label: "Type", type: "data", sortable: true, width: 160 },
		{ fieldname: "condition", label: "Condition", type: "status", width: 120, colors: CONDITION_COLORS },
		{ fieldname: "make", label: "Make/Model", type: "data", width: 165, format: (value, row) => [value, row.model].filter(Boolean).join(" / ") },
		{ fieldname: "serial_no", label: "Serial No", type: "data", width: 135 },
		{ fieldname: "qty", label: "Qty", type: "int", width: 70 },
		{ fieldname: "mapping_status", label: "Mapping", type: "data", width: 110 },
		{ fieldname: "asset_value", label: "Value", type: "currency", width: 130, access: { policy: "components.fixedAssets.create" } },
		{ fieldname: "last_verification", label: "Last verified", type: "data", width: 200, format: (_value, row) => formatLastVerified(row) },
	],
	filters: [
		{ fieldname: "location", label: "Location", type: "link", doctype: "Location" },
		{ fieldname: "asset_type", label: "Asset Type", type: "link", doctype: "EYP Asset Type", queryKey: "active" },
		{ fieldname: "asset_status", label: "Asset Status", type: "select", placeholder: "Select…", options: Object.keys(STATUS_COLORS) },
		{ fieldname: "mapping_status", label: "Mapping Status", type: "select", placeholder: "Select…", options: ["Mapped", "Unmapped", "New Code"] },
		{ fieldname: "condition", label: "Condition", type: "select", placeholder: "Select…", options: ASSET_CONDITIONS },
	],
	export: {
		label: "Download Excel",
		access: { policy: "components.auditTabs.fixedAssets" },
		download: ({ filters, search }) => downloadFixedAssets(search ? { filters, search } : { filters }),
	},
	detail: { component: () => import("@/components/audit/FixedAssetDetailDialog.vue") },
}
