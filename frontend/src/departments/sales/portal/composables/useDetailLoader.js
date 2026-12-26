import { ref, shallowRef } from "vue"
import { notifyError } from "@/api/notify"

/** Loads one detail document; a newer load wins and a different document never shows the previous one. */
export function useDetailLoader(fetcher, fallbackMessage) {
	const data = shallowRef(null)
	const loadedName = ref("")
	const isLoading = ref(false)
	const isRefreshing = ref(false)
	const error = ref("")
	let generation = 0

	async function load(name, { refresh = false } = {}) {
		const current = ++generation
		if (!refresh || name !== loadedName.value) {
			data.value = null
			loadedName.value = ""
		}
		isLoading.value = !refresh
		isRefreshing.value = refresh
		error.value = ""
		try {
			const result = await fetcher(name)
			if (current !== generation) return
			data.value = result
			loadedName.value = name
		} catch (loadError) {
			if (current !== generation) return
			error.value = loadError.message || fallbackMessage
			notifyError(loadError)
		} finally {
			if (current === generation) isLoading.value = isRefreshing.value = false
		}
	}

	/** Actions may run only on the document the route names, loaded cleanly. */
	function isLoadedFor(name) {
		return Boolean(data.value) && loadedName.value === name && !error.value && !isLoading.value
	}

	return { data, isLoading, isRefreshing, error, load, isLoadedFor }
}
