import { displayAttributes } from "@/utils/item-attributes"
export const QUANTITY_LABEL = "Quantity"
export const SIZE_SLOTS = Array.from({ length: 10 }, (_, index) => `size${index + 1}`)

export function normalizeUom(uom) {
	return ({ piece: "Piece", pieces: "Piece", pcs: "Piece", nos: "Piece", box: "Box", boxes: "Box" })[String(uom ?? "").trim().toLowerCase()] ?? uom
}

const UOM_PLURALS = { Box: "Boxes", Piece: "Pieces", Unit: "Units", Carton: "Cartons" }

export function pluralUom(uom) {
	return UOM_PLURALS[normalizeUom(uom)] ?? uom ?? ""
}

/** "Boxes" or "Pieces" when every group shares one UOM, else "Mixed". */
export function getUomLabel(groups) {
	const uoms = new Set(groups.map((group) => normalizeUom(group.uom)))
	if (uoms.size === 0) return ""
	return uoms.size === 1 ? pluralUom([...uoms][0]) : "Mixed"
}

/** Per-label values of one quantity set: original, or a set the server sums (pending, cancelled, billed, packed, delivered). */
export function getSetValues(group, set) {
	if (set === "original") return { ...group.qty }
	return { ...(group[set] ?? {}) }
}

function sum(values) {
	return Object.values(values).reduce((total, value) => total + (Number(value) || 0), 0)
}

/** Grid rows for a set, dropping groups with nothing in it. */
export function getGridRows(groups, set) {
	return groups
		.map((group) => {
			const values = getSetValues(group, set)
			return { group, values, total: sum(values) }
		})
		.filter((row) => set === "original" || Object.values(row.values).some((value) => Number(value) !== 0))
}

export function getGrandTotal(rows) {
	return rows.reduce((total, row) => total + row.total, 0)
}

/** The ten slot columns of one table: a header line per shown size type of its rows, by type name.
 * Equal lines show once, a hidden type adds no line and a blank slot stays "" so lines align (backend items/matrix). */
export function getSizeColumns(sizeTypes, typeNames) {
	const lines = new Map()
	for (const name of [...new Set(typeNames)].filter(Boolean).sort()) {
		const slots = sizeTypes[name]
		if (!slots?.length || slots[0].show === false || slots[0].show === 0) continue
		const line = SIZE_SLOTS.map((slot) => getSlotLabel(sizeTypes, name, slot) ?? "")
		lines.set(JSON.stringify(line), line)
	}
	return SIZE_SLOTS.map((slot, index) => ({ slot, index, lines: [...lines.values()].map((line) => line[index]) }))
}

/** Fusion's order process header: every shown type of `headerTypes` stacked; a slot stays when a line labels it
 * or a row's own (even hidden) type maps it. */
export function getHeaderColumns(sizeTypes, headerTypes, rowTypes) {
	return getSizeColumns(sizeTypes, headerTypes).filter((column) => column.lines.some(Boolean) || rowTypes.some((type) => getSlotLabel(sizeTypes, type, column.slot)))
}

/** The size type's label at a named slot, or null. */
export function getSlotLabel(sizeTypes, typeName, slot) {
	return sizeTypes[typeName]?.find((value) => value.slot === slot)?.label ?? null
}

/** A missing slot is blank; signed quantities retain their sign. */
export function getSlotValue(row, sizeTypes, index) {
	const label = getSlotLabel(sizeTypes, row.group.size_type, SIZE_SLOTS[index])
	const value = label ? row.values[label] : null
	return Number(value) ? value : null
}

/** Rows without a size type, one table per attribute set (legacy ItemGroupTable). */
export function getFallbackTables(rows) {
	const tables = new Map()
	for (const row of rows.filter((item) => !item.group.size_type)) {
		const attributes = Object.keys(displayAttributes(row.group.attributes)).sort()
		const values = row.group.primary_attribute_values?.length ? row.group.primary_attribute_values : [QUANTITY_LABEL]
		const key = JSON.stringify([row.group.primary_attribute, attributes, [...values].sort()])
		if (!tables.has(key)) tables.set(key, { key, attributes, values, rows: [] })
		tables.get(key).rows.push(row)
	}
	return [...tables.values()]
}

export function sortRows(rows, order) {
	if (!order) return rows
	const direction = order === "asc" ? 1 : -1
	return [...rows].sort((a, b) => (a.total - b.total) * direction)
}

/** Groups split by UOM in first-appearance order. */
export function splitByUom(groups) {
	const sections = new Map()
	for (const group of groups) {
		const uom = normalizeUom(group.uom)
		if (!sections.has(uom)) sections.set(uom, [])
		sections.get(uom).push(group)
	}
	return [...sections].sort(([a], [b]) => (a === "Box" ? -1 : a === "Piece" ? 1 : 0) - (b === "Box" ? -1 : b === "Piece" ? 1 : 0)).map(([uom, items]) => ({ uom, label: pluralUom(uom), groups: items }))
}

/** Screen items (`item_name`, `size_type`, `attributes`, `qty`) as grid groups; `group.item` is the item itself.
 * An item whose size type is unknown shows in an attribute table. */
export function itemsToGrid(items, sizeTypes, keyOf = (item) => item.key) {
	return {
		size_types: sizeTypes,
		groups: items.map((item) => ({
			...item,
			key: keyOf(item),
			product_name: item.item_name ?? item.product_name,
			size_type: sizeTypes[item.size_type] ? item.size_type : null,
			attributes: item.attributes ?? {},
			qty: item.qty ?? {},
			item,
		})),
	}
}
