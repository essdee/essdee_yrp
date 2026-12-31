import { computed, ref } from "vue"
import { defineStore } from "pinia"
import { getSizeMetadata } from "@/api/items"

/** Fusion's shared size catalogue: concurrent readers share one request, failures can be retried. */
export const useItemSizesStore = defineStore("item-sizes", () => {
	const metadata = ref(null)
	let pending = null
	const sizeTypes = computed(() => Object.fromEntries(
		Object.entries(metadata.value?.size_types ?? {}).map(([name, slots]) => [
			name, slots.map((slot) => ({ ...slot, show: true })),
		]),
	))

	function ensureLoaded() {
		if (metadata.value) return Promise.resolve(metadata.value)
		if (!pending) pending = getSizeMetadata().then((data) => (metadata.value = data)).finally(() => (pending = null))
		return pending
	}

	function withSizes(grid) {
		if (!grid) return grid
		return { ...grid, size_types: sizeTypes.value, ...(grid.dispatch ? { dispatch: withSizes(grid.dispatch) } : {}) }
	}

	return { metadata, sizeTypes, ensureLoaded, withSizes }
})
