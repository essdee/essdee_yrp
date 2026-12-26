/** Fusion uses each item’s primary values, preserving their order and including zero-quantity sizes. */
function getSizeLabels(group) {
	return group.primary_attribute_values?.length ? group.primary_attribute_values : Object.keys(group.qty)
}

/** Fusion retail tables: one size type per table, with the quantity sets under each item. */
export function getQuantityTables(grid, sets) {
	const tables = new Map()
	for (const group of grid.groups) {
		const key = group.size_type || "attributes"
		if (!tables.has(key)) tables.set(key, { key, headers: [], items: [] })
		const table = tables.get(key)
		const labels = getSizeLabels(group)
		for (const label of labels) if (!table.headers.includes(label)) table.headers.push(label)
		const rows = sets.map((set) => {
			const values = group[set.key] ?? {}
			return { ...set, values, total: Object.values(values).reduce((sum, value) => sum + Number(value || 0), 0) }
		}).filter((row) => !row.hideEmpty || Object.values(row.values).some((value) => Number(value) > 0))
		table.items.push({ group, rows })
	}
	return [...tables.values()]
}
