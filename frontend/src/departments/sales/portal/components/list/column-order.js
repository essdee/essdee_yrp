import { getActivePinia } from "pinia"
import { computed, ref, toValue, watch } from "vue"
import { useBootStore } from "@/stores/boot"

const STORAGE_PREFIX = "partner:columns"

function getLeaves(node) {
	return node.fieldname ? [node.fieldname] : node.children.flatMap(getLeaves)
}

/** The draggable units in table order: each top-level header group (its columns move together, named by its
 * first column) or column. */
export function getUnits(columns, header = []) {
	const nodes = header.length ? header : columns.map((column) => ({ fieldname: column.fieldname }))
	return nodes.map((node) => {
		const leaves = getLeaves(node)
		return { id: node.fieldname ?? `group:${leaves[0]}`, node, leaves }
	})
}

/** The saved order applied to `ids`: saved units first in their order, a unit the save does not know at its
 * own index, so a new column appears where the report puts it. */
export function applyOrder(ids, saved = []) {
	const known = saved.filter((id) => ids.includes(id))
	const ordered = [...known]
	ids.forEach((id, index) => {
		if (!known.includes(id)) ordered.splice(Math.min(index, ordered.length), 0, id)
	})
	return ordered
}

/** `ids` with `from` moved to where `to` is: after it when moving right, before it when moving left. */
export function moveUnit(ids, from, to) {
	if (from === to || !ids.includes(from) || !ids.includes(to)) return ids
	const next = ids.filter((id) => id !== from)
	next.splice(next.indexOf(to) + (ids.indexOf(from) < ids.indexOf(to) ? 1 : 0), 0, from)
	return next
}

function readSaved(storageKey) {
	try {
		const saved = JSON.parse(localStorage.getItem(storageKey) ?? "[]")
		return Array.isArray(saved) ? saved.filter((id) => typeof id === "string") : []
	} catch {
		return []
	}
}

function writeSaved(storageKey, ids) {
	try {
		if (ids.length) localStorage.setItem(storageKey, JSON.stringify(ids))
		else localStorage.removeItem(storageKey)
	} catch {
		// Keep the order for this page only.
	}
}

/**
 * Drag-and-drop column order of one table (`key`), saved per user in this browser like the theme and density.
 * Returns the ordered `columns` and `header`, `move(from, to)` by unit id, `reset()` and `isCustomized`.
 */
export function useColumnOrder(key, columns, header = () => []) {
	const boot = getActivePinia() ? useBootStore() : null
	const storageKey = computed(() => `${STORAGE_PREFIX}:${boot?.user ?? "Guest"}:${toValue(key)}`)
	const saved = ref([])
	watch(storageKey, (next) => (saved.value = readSaved(next)), { immediate: true, flush: "sync" })

	const units = computed(() => getUnits(toValue(columns), toValue(header)))
	const order = computed(() => applyOrder(units.value.map((unit) => unit.id), saved.value))
	const byId = computed(() => new Map(units.value.map((unit) => [unit.id, unit])))
	const orderedColumns = computed(() => {
		const byField = new Map(toValue(columns).map((column) => [column.fieldname, column]))
		const ordered = order.value.flatMap((id) => byId.value.get(id).leaves).map((fieldname) => byField.get(fieldname)).filter(Boolean)
		const placed = new Set(ordered)
		return [...ordered, ...toValue(columns).filter((column) => !placed.has(column))]
	})
	const orderedHeader = computed(() => (toValue(header).length ? order.value.map((id) => byId.value.get(id).node) : []))
	const isCustomized = computed(() => saved.value.length > 0)

	function move(from, to) {
		const current = order.value
		const next = moveUnit(current, from, to)
		if (next === current) return
		saved.value = next
		writeSaved(storageKey.value, next)
	}

	function reset() {
		saved.value = []
		writeSaved(storageKey.value, [])
	}

	return { columns: orderedColumns, header: orderedHeader, move, reset, isCustomized }
}
