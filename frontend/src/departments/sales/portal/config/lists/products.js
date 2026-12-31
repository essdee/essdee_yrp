import { templatesApi } from "@/api/masters"
import { categoryFilter } from "@/components/list/category-filter"
import { formatNumber } from "@/components/list/format"
import { statusFilter } from "./customers"

const dash = (value) => value || "-"

/** Boxes per carton from the two piece counts: whole numbers stay whole, else 2 decimals. */
export function getBoxesPerCarton(row) {
	const carton = Number(row.custom_pieces_per_carton) || 0
	const box = Number(row.custom_pieces_per_box) || 0
	return carton && box ? formatNumber(Number((carton / box).toFixed(2))) : "-"
}

/** Category values go to the server as one filter; the masters API turns them into template names. */
export const serverCategoryFilter = { ...categoryFilter, toFilters: (value) => [["categories", "=", value]] }

/** Masters > Items: sales Item templates (a size range set), filtered by item type and category values. */
export const productsList = {
	key: "products",
	serverSearch: true,
	doctype: "Item",
	label: "Items",
	singular: "Item",
	sort: { fieldname: "name", order: "asc" },
	tabs: [{ key: "all", label: "All", ...templatesApi }],
	pageLengths: [50],
	pageRowNumbers: true,
	countUpperBound: 0,
	totals: [],
	footerCount: "item_name",
	emptyText: "No items found",
	filterDrawer: true,
	// Fusion Items clears the draft; Apply Filters commits it and closes the drawer.
	clearFiltersApplies: false,
	refresh: true,
	headerActions: true,
	filterTitle: "Filters",
	columns: [
		{ fieldname: "index", label: "S.No", type: "index", align: "center", width: 70 },
		{ fieldname: "item_name", label: "Item Name", type: "data", width: 300, thumbnail: "image" },
		{
			fieldname: "box_per_carton",
			label: "Box/Carton",
			type: "float",
			format: (_, row) => getBoxesPerCarton(row),
			width: 120,
		},
		{ fieldname: "custom_pieces_per_box", label: "Pcs/Box", type: "float", width: 120, format: (value) => (Number(value) ? formatNumber(value) : "-") },
		{ fieldname: "custom_size_range", label: "Size Range", type: "data", width: 160, format: dash },
		{ fieldname: "variants", label: "Variants", type: "int", width: 100 },
	],
	card: {
		title: "item_name",
		subtitle: "name",
		metrics: [
			{ label: "Box / carton", fieldname: "box_per_carton" },
			{ label: "Pieces / box", fieldname: "custom_pieces_per_box" },
			{ label: "Size range", fieldname: "custom_size_range" },
		],
	},
	filters: [
		/** The Item Type (level 1) is always Apparels, so it is no choice; its Categories are the filters. */
		serverCategoryFilter,
		{ fieldname: "custom_size_range", label: "Size Range", type: "link", doctype: "SD YRP FG Item Size Range" },
		{ fieldname: "item_group", label: "Item Group", type: "link", doctype: "Item Group", queryKey: "leaf" },
		/** Fusion's Tags multiselect: templates carrying any selected tag. */
		{ fieldname: "tags", label: "Tags", type: "multi-link", doctype: "Tag" },
		statusFilter,
	],
	detail: { component: () => import("@/components/masters/templates/TemplateDetailDialog.vue") },
}
