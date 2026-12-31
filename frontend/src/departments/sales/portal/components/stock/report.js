import { displayAttributes } from "@/utils/item-attributes"
import { categoryFilter } from "@/components/list/category-filter"
import { shiftToday } from "@/config/reports/dates"

/** Fusion StockReportTab titles per mode. */
export const REPORT_TITLES = { stock: "Itemwise Stock Details", inward: "Datewise Item Inward", outward: "Datewise Item Outward" }

const choices = (options) => async (text) => {
	const query = text.trim().toLowerCase()
	return options.filter((option) => option.toLowerCase().includes(query)).map((value) => ({ value }))
}

/** Internal users can select configured warehouses, with the default preselected in every mode.
 * Item Stock adds item columns and zero quantities; datewise modes add the period. */
export function getReportFilters(mode, warehouses, columns, isInternal = true) {
	const defaults = warehouses.filter((row) => row.is_default).map((row) => row.name)
	const isStock = mode === "stock"
	return [
		...(!isInternal ? [] : [{ fieldname: "warehouses", label: "Warehouses", type: "multi-link", placeholder: "Select warehouses", doctype: "Warehouse", queryKey: "leaf", default: () => [...defaults] }]),
		...(isStock ? [] : [{ fieldname: "dates", label: "Date", type: "date-range", rangeLabels: ["From Date", "To Date"], required: true, messages: { from: "Both start date and end date are required", to: "Both start date and end date are required" }, default: () => [shiftToday({ years: -1 }), shiftToday()] }]),
		...(isStock ? [{ fieldname: "item_columns", label: "Item Columns", type: "multi-link", placeholder: "Select columns", search: choices(columns) }] : []),
		categoryFilter,
		{ fieldname: "tags", label: "Tags", type: "multi-link", doctype: "Tag", placeholder: "Search Tags" },
		...(isStock ? [{ fieldname: "remove_zero", label: "Remove zero quantities", type: "check" }] : []),
	]
}

/** Filter values as the stock report API reads them. */
export function toServerFilters(values) {
	const [from_date = "", to_date = ""] = values.dates ?? []
	return { warehouses: values.warehouses ?? [], categories: values.categories || {}, tags: values.tags ?? [], from_date, to_date }
}

function matchesSearch(group, query) {
	const values = [group.product_name, group.product, ...Object.values(displayAttributes(group.attributes)), ...Object.values(group.categories ?? {})]
	return values.some((value) => String(value ?? "").toLowerCase().includes(query))
}

/** Fusion's shown rows: the search over item and category values; Item Stock also drops rows without positive
 * stock (Remove zero) and sorts by stock, most first. */
export function getVisibleGroups(groups, mode, values, search) {
	const query = search.trim().toLowerCase()
	const isStock = mode === "stock"
	const shown = groups.filter((group) => {
		if (isStock && values.remove_zero && !(Number(group.total) > 0)) return false
		return !query || matchesSearch(group, query)
	})
	return isStock ? [...shown].sort((first, second) => Number(second.total) - Number(first.total)) : shown
}

/** Fusion's XLSX: S.No, Item, the chosen item columns, Attributes, the non-zero Quantities and Total Boxes. */
export function getExportTable(groups, columns) {
	return {
		columns: [
			{ fieldname: "index", label: "S.No", type: "index" },
			{ fieldname: "item", label: "Item", type: "data" },
			...columns.map((column) => ({ fieldname: `category:${column}`, label: column, type: "data" })),
			{ fieldname: "attributes", label: "Attributes", type: "data" },
			{ fieldname: "quantities", label: "Quantities", type: "data" },
			{ fieldname: "total", label: "Total Boxes", type: "float" },
		],
		rows: groups.map((group) => ({
			item: group.product_name,
			...Object.fromEntries(columns.map((column) => [`category:${column}`, group.categories?.[column] ?? ""])),
			attributes: Object.entries(displayAttributes(group.attributes)).map(([key, value]) => `${key}: ${value}`).join(", "),
			quantities: Object.entries(group.qty ?? {}).filter(([, value]) => Number(value)).map(([key, value]) => `${key}: ${value}`).join(", "),
			total: group.total,
		})),
	}
}

/** Fusion's movement tabs: Item Stock and Datewise Inward show received entries and dispatched packing slips;
 * Datewise Outward shows consumed entries. */
export function getMovementKinds(mode) {
	if (mode === "outward") return [{ key: "consume", label: "Outward Stock" }]
	return [
		{ key: "inward", label: "Inward Stock" },
		{ key: "outward", label: "Outward Stock" },
	]
}

/** Movement lines whose entry columns contain the search text. */
export function searchMovements(groups, columns, search) {
	const query = search.trim().toLowerCase()
	if (!query) return groups
	return groups.filter((group) => columns.some((column) => String(group[column.fieldname] ?? "").toLowerCase().includes(query)))
}
