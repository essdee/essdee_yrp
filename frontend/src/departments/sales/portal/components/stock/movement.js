import { displayAttributes } from "@/utils/item-attributes"

/** Fusion sorts missing metadata last in either direction and preserves source order for ties. */
export function sortMovements(groups, key, direction) {
	const value = (group) => {
		if (key.startsWith("attribute:")) return displayAttributes(group.attributes)[key.slice(10)]
		if (key.startsWith("qty:")) return Number(group.qty?.[key.slice(4)] || 0)
		if (key === "multiplier") return Number(group.multiplier || 1)
		if (key === "total") return Number(group.total || 0)
		return group[key]
	}
	return groups.map((group, index) => ({ group, index })).sort((a, b) => {
		const left = value(a.group), right = value(b.group)
		const empty = (cell) => cell == null || cell === ""
		if (empty(left) || empty(right)) return empty(left) === empty(right) ? a.index - b.index : empty(left) ? 1 : -1
		const comparison = typeof left === "number" && typeof right === "number" ? left - right : String(left).localeCompare(String(right), undefined, { numeric: true, sensitivity: "base" })
		return comparison ? (direction === "asc" ? comparison : -comparison) : a.index - b.index
	}).map(({ group }) => group)
}

/** Movement headers use the item's actual quantities, without unrelated size-type slots. */
export function movementColumns(data, kind) {
	const groups = data?.groups ?? []
	const attributes = [...new Set(groups.flatMap((group) => Object.keys(displayAttributes(group.attributes))))]
	const sizes = groups[0]?.primary_attribute_values?.length ? groups[0].primary_attribute_values : [...new Set(groups.flatMap((group) => Object.keys(group.qty ?? {})))]
	return [
		...(data?.columns ?? []).map(({ fieldname, label }) => ({ key: fieldname, label })),
		...attributes.map((name) => ({ key: `attribute:${name}`, label: name })),
		...sizes.map((size) => ({ key: `qty:${size}`, label: size === "default" ? "Quantity" : size, numeric: true })),
		...(kind === "inward" ? [] : [{ key: "multiplier", label: "Multiplier", numeric: true }]),
		{ key: "total", label: "Total Boxes", numeric: true },
	]
}

/** The footer row: sums of every quantity and total column, "Total" in the first column, other columns blank. */
export function movementTotals(rows, headers) {
	const amount = (group, key) => (key === "total" ? Number(group.total || 0) : Number(group.qty?.[key.slice(4)] || 0))
	return Object.fromEntries(headers.map((column, index) => {
		if (index === 0) return [column.key, "Total"]
		if (column.key !== "total" && !column.key.startsWith("qty:")) return [column.key, ""]
		return [column.key, Math.round(rows.reduce((sum, group) => sum + amount(group, column.key), 0) * 1e6) / 1e6]
	}))
}
