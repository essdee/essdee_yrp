import { assetVerificationsApi } from "@/api/audit"
import { statusColors } from "@/config/status"

const STATUS_COLORS = statusColors["EYP Asset Verification"]

/** Audit > Fixed Assets: the verifications of the fixed asset register, newest first; a row opens its locations. */
export const assetVerificationsList = {
	key: "asset-verifications",
	doctype: "EYP Asset Verification",
	label: "Asset Verifications",
	singular: "Asset Verification",
	access: { policy: "components.auditTabs.fixedAssets" },
	sort: { fieldname: "creation", order: "desc" },
	tabs: [{ key: "all", label: "All", ...assetVerificationsApi }],
	pageLengths: [20],
	refresh: true,
	live: true,
	tableOnMobile: false,
	mobileFields: true,
	filterDrawer: true,
	filterTitle: "Filters",
	emptyText: "No asset verifications found",
	columns: [
		{ fieldname: "title", label: "Title", type: "data", link: true, width: 200 },
		{ fieldname: "verification_date", label: "Date", type: "date", width: 130 },
		{ fieldname: "status", label: "Status", type: "status", width: 120, colors: STATUS_COLORS },
		{ fieldname: "creation", label: "Created On", type: "datetime", width: 170 },
	],
	filters: [
		{ fieldname: "verification_date", label: "Date", type: "date-range", rangeLabels: ["From", "To"] },
		{ fieldname: "status", label: "Status", type: "select", placeholder: "Select…", options: Object.keys(STATUS_COLORS) },
	],
	detail: { component: () => import("@/components/audit/AssetVerificationDetailDialog.vue") },
}
