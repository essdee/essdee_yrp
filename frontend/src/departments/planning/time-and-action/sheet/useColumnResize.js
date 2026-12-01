import { computed, ref, toValue } from "vue"

import { MIN_COLUMN_WIDTH } from "./sheetLayout.js"

/**
 * Header right-edge resize of a grid: `sizedColumns` carries the live width while dragging, never below the column's
 * `minWidth` (else MIN_COLUMN_WIDTH); `onResize(key, width)` gets the final width once the pointer is released.
 */
export function useColumnResize(columns, onResize) {
	const resizing = ref(null)
	const sizedColumns = computed(() => toValue(columns).map((column) => (
		resizing.value?.key === column.key ? { ...column, width: resizing.value.width } : column
	)))

	function startResize(event, column) {
		const handle = event.currentTarget
		const startX = event.clientX
		resizing.value = { key: column.key, width: column.width }
		handle.setPointerCapture(event.pointerId)
		const move = (moveEvent) => {
			resizing.value = { key: column.key, width: Math.max(column.minWidth ?? MIN_COLUMN_WIDTH, column.width + moveEvent.clientX - startX) }
		}
		const finish = () => {
			handle.removeEventListener("pointermove", move)
			handle.removeEventListener("pointerup", finish)
			handle.removeEventListener("pointercancel", finish)
			if (resizing.value.width !== column.width) onResize(column.key, resizing.value.width)
			resizing.value = null
		}
		handle.addEventListener("pointermove", move)
		handle.addEventListener("pointerup", finish)
		handle.addEventListener("pointercancel", finish)
	}

	return { sizedColumns, resizing, startResize }
}
