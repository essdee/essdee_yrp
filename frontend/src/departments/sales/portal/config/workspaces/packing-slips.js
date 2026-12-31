import { withListDefaults } from "@/config/lists/defaults"
import { packingSlipsList } from "@/config/lists/packing-slips"
import { pickupManifestsList } from "@/config/lists/pickup-manifests"
import { dailyCartonCountReport } from "@/config/reports/daily-carton-count"
import { datewiseItemPackedReport } from "@/config/reports/datewise-item-packed"
import { withReportDefaults } from "@/config/reports/defaults"

const slips = withListDefaults(packingSlipsList)
const manifests = withListDefaults(pickupManifestsList)
const packedItems = withReportDefaults(datewiseItemPackedReport)
const dailyCartons = withReportDefaults(dailyCartonCountReport)
const listTab = (key, label, extra = {}) => ({
	key,
	label,
	type: "list",
	list: slips,
	fixedTab: key,
	badge: "records",
	detailPath: ":name",
	...extra,
})

/** Fusion PackingSlipListView: one tab per stage, bulk actions on the selected rows and Create. */
export const packingSlipsWorkspace = {
	key: "packing-slips",
	path: "packing-slips",
	alias: ["packing_slips"],
	label: "Packing Slips",
	title: "Packing Slips",
	subtitle: slips.description,
	description: slips.tileDescription,
	icon: "package",
	gate: slips.access,
	actions: [
		{ key: "create", label: "Create", icon: "plus", to: { name: "order-process" }, access: { policy: "components.packingSlipActions.create" } },
	],
	selectionActions: () => import("@/components/packing-slips/PackingSlipBulkActions.vue"),
	tabs: [
		listTab("draft", "Draft", { default: true }),
		listTab("packing_initiated", "Packing Initiated"),
		listTab("packing_completed", "Packing Completed"),
		listTab("invoiced", "Invoiced"),
		{
			key: "manifested",
			label: "Manifested",
			type: "list",
			list: manifests,
			fixedTab: "all",
			detailPath: "manifest/:name",
			access: manifests.access,
		},
		listTab("dispatched", "Dispatched"),
		listTab("delivered", "Delivered"),
		listTab("all", "All Packing Slip"),
		{ key: "datewise_item_packed", label: "Datewise Item Packed", type: "report", report: packedItems, access: packedItems.access },
		{ key: "daily_carton_count", label: "Daily Carton Count", type: "report", report: dailyCartons, access: dailyCartons.access },
	],
}
