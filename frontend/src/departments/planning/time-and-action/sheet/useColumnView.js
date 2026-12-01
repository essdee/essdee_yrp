import { shallowRef, toValue, watch } from "vue"

import { applyView, defaultAccessor, keepOrder } from "./sheetFilters.js"

/**
 * Filtered and sorted rows of a grid. Recomputed when the row list or the view changes, not when a cell is edited in place.
 * While `hold()` is true (a grid input has focus) a new row list keeps the shown order; call `refresh()` after the save or on blur.
 */
export function useColumnView({ columns, rows, filters, sorts, accessor = defaultAccessor, hold = () => false }) {
	const displayed = shallowRef([])
	const refresh = () => {
		displayed.value = applyView(toValue(columns), toValue(rows), { filters: toValue(filters), sorts: toValue(sorts) }, accessor)
	}
	watch(() => toValue(rows), (next) => {
		if (hold()) displayed.value = keepOrder(displayed.value, next)
		else refresh()
	})
	watch([() => toValue(columns), () => toValue(filters), () => toValue(sorts)], refresh, { immediate: true })
	return { displayed, refresh }
}
