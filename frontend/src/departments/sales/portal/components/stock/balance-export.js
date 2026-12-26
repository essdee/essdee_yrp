import { displayAttributes } from "@/utils/item-attributes"
import { getSlotLabel, SIZE_SLOTS } from "@/components/detail/grid/grid"

/** Fusion's stock-only workbook has a size-column section, then one section per attribute layout. */
export function balanceExport(groups, sizeTypes, extra = []) {
	const sections = []
	const sized = groups.filter((group) => group.size_type)
	if (sized.length) {
		const types = [...new Set(sized.map((group) => group.size_type))]
		const columns = SIZE_SLOTS.map((slot) => ({ slot, label: [...new Set(types.map((type) => getSlotLabel(sizeTypes, type, slot) || "--"))].join("\n") }))
		sections.push({ groups: sized, columns, attributes: [] })
	}
	const fallback = new Map()
	for (const group of groups.filter((row) => !row.size_type)) {
		const attributes = Object.keys(displayAttributes(group.attributes))
		const values = group.sizes?.length ? group.sizes : Object.keys(group.qty ?? {})
		const key = JSON.stringify([attributes, values])
		if (!fallback.has(key)) fallback.set(key, { groups: [], attributes, columns: values.map((value) => ({ value, label: value })) })
		fallback.get(key).groups.push(group)
	}
	sections.push(...fallback.values())
	const rows = []
	for (const section of sections) {
		if (rows.length) rows.push([])
		rows.push(["S.No", "Item Name", ...extra, ...section.attributes, "Type", ...section.columns.map((column) => column.label), "Total Boxes"])
		section.groups.forEach((group, index) => rows.push([
			index + 1, group.product_name, ...extra.map((column) => group.categories?.[column] || ""), ...section.attributes.map((attribute) => group.attributes[attribute] || ""), "Stock",
			...section.columns.map((column) => {
				const label = column.slot ? getSlotLabel(sizeTypes, group.size_type, column.slot) : column.value
				return group.qty?.[label] ?? (group.primary_attribute_values?.includes(label) ? 0 : null)
			}), group.total,
		]))
	}
	const width = Math.max(0, ...rows.map((row) => row.length))
	const padded = rows.map((row) => [...row, ...Array(width - row.length).fill(null)])
	return { columns: (padded.shift() ?? []).map((label) => ({ label: label ?? "", type: "data" })), rows: padded }
}
