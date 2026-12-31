import { useBootStore } from "@/stores/boot"

export const warehouseFilter = {
	fieldname: "warehouse",
	label: "Warehouses",
	type: "multi-link",
	doctype: "Warehouse",
	placeholder: "Select stock warehouses",
	queryKey: "leaf",
	access: () => useBootStore().isInternal,
	default: () => {
		const name = useBootStore().defaultStockWarehouse
		return name ? [name] : []
	},
}
