import { moveColumnLabel, orderColumns } from "../../../../components/reports/columnLayout.js"

/** A viewer's sheet layout: column key `order`, `visibility` overrides by key and `frozen` keys. */
export function emptySheetLayout() {
	return { order: [], visibility: {}, frozen: [] }
}

const isPlainObject = (value) => Boolean(value) && typeof value === "object" && !Array.isArray(value)

export function parseSheetLayout(saved) {
	if (!isPlainObject(saved)) return emptySheetLayout()
	return {
		order: Array.isArray(saved.order) ? saved.order.map(String) : [],
		visibility: isPlainObject(saved.visibility) ? saved.visibility : {},
		frozen: Array.isArray(saved.frozen) ? saved.frozen.map(String) : [],
	}
}

export function isLayoutCustomized(layout) {
	return Boolean(layout.order.length || Object.keys(layout.visibility).length || layout.frozen.length)
}

export const isColumnVisible = (column, layout) => layout.visibility[column.key] ?? !column.defaultHidden

/** Every column in the saved order, hidden ones included. */
export function orderedColumns(columns, layout) {
	return orderColumns(columns, layout.order, { labelOf: (column) => column.key })
}

/** Visible columns to render: frozen ones first, each flagged `frozen`, the last of them `lastFrozen`. */
export function arrangeColumns(columns, layout) {
	const frozen = new Set(layout.frozen)
	const visible = orderedColumns(columns, layout).filter((column) => isColumnVisible(column, layout))
	const pinned = visible.filter((column) => frozen.has(column.key))
	const rest = visible.filter((column) => !frozen.has(column.key))
	return [
		...pinned.map((column, index) => ({ ...column, frozen: true, lastFrozen: index === pinned.length - 1 })),
		...rest.map((column) => ({ ...column, frozen: false, lastFrozen: false })),
	]
}

/** Sticky `left` in px of each frozen column by key. */
export function frozenOffsets(arranged) {
	const offsets = {}
	let left = 0
	for (const column of arranged) {
		if (!column.frozen) break
		offsets[column.key] = left
		left += column.width
	}
	return offsets
}

/** Layout with column `key` dropped just before column `targetKey`. */
export function moveColumn(columns, layout, key, targetKey) {
	const order = orderedColumns(columns, layout).map((column) => column.key)
	const target = order.indexOf(targetKey)
	if (key === targetKey || target < 0) return layout
	return { ...layout, order: moveColumnLabel(order, key, target) }
}

export function setVisible(layout, key, visible) {
	return { ...layout, visibility: { ...layout.visibility, [key]: visible } }
}

export function setFrozen(layout, key, frozen) {
	const rest = layout.frozen.filter((entry) => entry !== key)
	return { ...layout, frozen: frozen ? [...rest, key] : rest }
}
