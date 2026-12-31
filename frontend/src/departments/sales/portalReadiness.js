import { ref } from "vue"

/** Flips to true once a Sales portal page's primary list or view has finished its initial load. */
export const salesPortalReady = ref(false)

export function markSalesPortalReady() {
	salesPortalReady.value = true
}

export function resetSalesPortalReady() {
	salesPortalReady.value = false
}
