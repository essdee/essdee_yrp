import { ref } from "vue"

const CATEGORIES = [
	{ key: "suggested", legacyKey: "high" },
	{ key: "acknowledgement", legacyKey: "mid" },
	{ key: "blocked", legacyKey: "low" },
]

export function emptyTransportSuggestions() {
	return { suggested: {}, acknowledgement: {}, blocked: {} }
}

/** Fusion dialog rows: suggested, then acknowledgement, then blocked, each tagged with its category. */
export function flattenSuggestions(suggestions) {
	return CATEGORIES.flatMap(({ key, legacyKey }) => {
		const groups = suggestions?.[key] || suggestions?.[legacyKey] || {}
		const values = Array.isArray(groups) ? groups : Object.values(groups)
		return values.flatMap((group) => (Array.isArray(group) ? group : [])).map((suggestion) => ({ ...suggestion, category: key }))
	})
}

/** Fusion useTransportSuggestions: load for the chosen delivery address; choosing sets the transport. */
export function useTransportSuggestions({ load, address, transport, toast }) {
	const suggestions = ref(emptyTransportSuggestions())
	const isOpen = ref(false)
	const isLoading = ref(false)

	async function open() {
		if (!address.value) return toast.warn("Delivery Address Required", "Please Select The Delivery Address For Customer")
		isLoading.value = true
		isOpen.value = false
		suggestions.value = emptyTransportSuggestions()
		try {
			suggestions.value = (await load(address.value)) || emptyTransportSuggestions()
			isOpen.value = true
		} catch (error) {
			toast.error("Transport Suggestions Failed", error?.message || "Unable to load transport suggestions.")
		} finally {
			isLoading.value = false
		}
	}

	function choose(value) {
		if (!value) return
		transport.value = value
		isOpen.value = false
	}

	return { suggestions, isOpen, isLoading, open, choose }
}
