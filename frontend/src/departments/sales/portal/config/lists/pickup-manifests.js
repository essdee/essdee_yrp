import { pickupManifestsApi } from "@/api/packing-slips"
import { statusColors } from "@/config/status"

const MANIFESTED = { policy: "components.packingSlipTabs.manifested" }
const STATUS_OPTIONS = [
	{ label: "Draft", value: "0" },
	{ label: "Dispatched", value: "1" },
	{ label: "Cancelled", value: "2" },
]

// Fusion searches its raw response, whose timestamps are day-first with seconds.
function searchTimestamp(value) {
	return String(value ?? "").replace(
		/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}:\d{2}:\d{2})(?:\.\d+)?$/,
		"$3/$2/$1 $4",
	)
}

/** Packing Slips > Manifested: Fusion PickupManifestTab, on the manifest list API and its count twin. */
export const pickupManifestsList = {
	key: "pickup-manifests",
	doctype: "EYP Pickup Manifest",
	label: "Pickup Manifests",
	singular: "Pickup Manifest",
	access: [MANIFESTED, { doctype: "EYP Pickup Manifest", ptype: "read" }],
	sort: { fieldname: "creation", order: "desc" },
	tabs: [{ key: "all", label: "All", ...pickupManifestsApi }],
	pageLengths: [200],
	/** Fusion shows the exact count. */
	countUpperBound: 0,
	searchPlaceholder: "Search Manifests",
	searchRows: (rows, query) => {
		const term = query.trim().toLowerCase()
		return rows.filter((row) => !term || [
			row.name, searchTimestamp(row.creation), searchTimestamp(row.modified),
			row.vehicle_no, row.warehouse_dispatched_date, row.transport, row.status, row.total_no_of_cartons,
		].some((value) => String(value || "").toLowerCase().includes(term)))
	},
	filterDrawer: true,
	filterTitle: "Pickup Manifest Filters",
	refresh: true,
	keepRowsOnError: true,
	emptyText: "No pickup manifests found",
	columns: [
		{ fieldname: "name", label: "Manifest", type: "data", link: true, width: 150, sortable: true },
		{ fieldname: "creation", label: "Created At", type: "datetime", width: 170, sortable: true },
		{ fieldname: "vehicle_no", label: "Vehicle Number", type: "data", width: 160 },
		{ fieldname: "warehouse_dispatched_date", label: "Warehouse Dispatched At", type: "date", width: 190 },
		{ fieldname: "total_no_of_cartons", label: "Cartons", type: "int", width: 90, align: "right" },
		{ fieldname: "status", label: "Status", type: "status", width: 130, colors: statusColors["EYP Pickup Manifest"] },
	],
	card: {
		title: "name",
		status: "status",
		lines: [{ fields: ["creation"] }, { fields: ["vehicle_no", "warehouse_dispatched_date"], fallback: "No vehicle yet" }],
		footer: { fieldname: "total_no_of_cartons", suffix: "cartons" },
	},
	filters: [
		{
			fieldname: "docstatus",
			label: "Status",
			type: "select",
			placeholder: "All statuses",
			options: STATUS_OPTIONS,
			format: (value) => STATUS_OPTIONS.find((option) => option.value === value)?.label ?? value,
		},
	],
	detail: { component: () => import("@/components/packing-slips/PickupManifestDialog.vue") },
}
