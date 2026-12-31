import { getGridRows } from "@/components/detail/grid/grid"

/** Fusion exports the actual quantity keys, including each item's unused sizes. */
export function getSummaryExport(grid) {
	const groups = getGridRows(grid.groups, "original").map(({ group }) => group)
	const sizes = [...new Set(groups.flatMap((group) => Object.keys(group.qty ?? {})))]
	return {
		columns: [{ label: "Item", type: "data" }, ...[...sizes, "Total"].map((label) => ({ label, type: "number" }))],
		rows: groups.map((group) => [group.product_name, ...sizes.map((size) => group.qty?.[size] ?? null), Number(group.total) || 0]),
	}
}
