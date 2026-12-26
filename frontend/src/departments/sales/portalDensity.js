import { ref } from "vue"

export const SALES_DENSITY_STORAGE_KEY = "partner:density"

export const SALES_DENSITY_OPTIONS = [
	{ value: "compact", label: "Compact", meta: "More rows" },
	{ value: "comfortable", label: "Comfortable", meta: "More space" },
]

function normalizeDensity(value) {
	return value === "comfortable" ? "comfortable" : "compact"
}

export function readSalesPortalDensity(storage = globalThis.localStorage) {
	try {
		return normalizeDensity(storage?.getItem(SALES_DENSITY_STORAGE_KEY))
	} catch {
		return "compact"
	}
}

export const salesPortalDensity = ref(readSalesPortalDensity())

export function setSalesPortalDensity(value, storage = globalThis.localStorage) {
	const next = normalizeDensity(value)
	salesPortalDensity.value = next
	try {
		storage?.setItem(SALES_DENSITY_STORAGE_KEY, next)
	} catch {
		// Private mode or blocked storage: keep the in-memory preference.
	}
	return next
}

if (typeof globalThis.window?.addEventListener === "function") {
	globalThis.window.addEventListener("storage", (event) => {
		if (event.key === SALES_DENSITY_STORAGE_KEY) {
			salesPortalDensity.value = normalizeDensity(event.newValue)
		}
	})
}
