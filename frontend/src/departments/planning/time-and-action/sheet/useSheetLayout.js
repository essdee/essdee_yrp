import { useToast } from "primevue/usetoast"
import { computed, onMounted, ref } from "vue"

import { getSheetLayout, saveSheetLayout } from "../../../../api/timeAndAction.js"
import { emptySheetLayout, hasSavedSheetState, isLayoutCustomized, parseSheetLayout, resetColumns } from "./sheetLayout.js"

/** The viewer's grid layout with its filters and sorts, kept in their Frappe user settings under `key` (the T&A sheet by default); saves run one after another so the last change wins.
 * With nothing saved under `key`, `fallback(saved)` builds the start layout from the default key's saved layout. */
export function useSheetLayout(key = undefined, { fallback = null } = {}) {
	const toast = useToast()
	const layout = ref(emptySheetLayout())
	const isCustomized = computed(() => isLayoutCustomized(layout.value))
	let saving = Promise.resolve()
	let changed = false

	onMounted(async () => {
		try {
			const saved = await getSheetLayout(key)
			const next = saved === null && fallback ? fallback(await getSheetLayout()) : parseSheetLayout(saved)
			if (!changed) layout.value = next
		} catch (reason) {
			toast.add({ severity: "warn", summary: "Saved column layout not loaded", detail: reason?.message, life: 5000 })
		}
	})

	function update(next) {
		changed = true
		layout.value = next
		const payload = hasSavedSheetState(next) ? next : null
		saving = saving.then(() => saveSheetLayout(payload, key)).catch((reason) => {
			toast.add({ severity: "error", summary: "Column layout not saved", detail: reason?.message, life: 5000 })
		})
	}

	return { layout, isCustomized, update, reset: () => update(resetColumns(layout.value)) }
}
