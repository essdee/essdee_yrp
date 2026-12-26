import { ref } from "vue"
import { defineStore } from "pinia"
import { getAssetLocations, getAssetTypes, getFixedAssetSummary } from "@/api/audit"
import { MOVEMENT_EVENT, REGISTER_EVENT, VERIFICATION_EVENT } from "@/components/audit/fixed-assets"
import { acquireSocket, releaseSocket } from "@/realtime/socket"
import { useBootStore } from "@/stores/boot"

/** Pinia store for Fixed Asset Summary, Asset Types, and ERPNext Locations, refreshed live over Socket.IO. */
export const useFixedAssetsStore = defineStore("fixedAssets", () => {
	const summary = ref(null)
	const summaryLoading = ref(false)
	const summaryError = ref("")
	const assetTypes = ref([])
	const locations = ref([])

	let summaryReq = 0

	async function loadSummary({ refresh = false } = {}) {
		const id = ++summaryReq
		if (!refresh) summaryLoading.value = true
		summaryError.value = ""
		try {
			const data = await getFixedAssetSummary()
			if (id === summaryReq) summary.value = data
		} catch (err) {
			if (id === summaryReq) summaryError.value = err?.message || "Failed to load asset summary"
		} finally {
			if (id === summaryReq) summaryLoading.value = false
		}
	}

	async function loadAssetTypes({ force = false } = {}) {
		if (!force && assetTypes.value.length) return assetTypes.value
		try {
			assetTypes.value = await getAssetTypes(1)
		} catch {
			// toast already shown by API
		}
		return assetTypes.value
	}

	async function loadLocations({ force = false } = {}) {
		if (!force && locations.value.length) return locations.value
		try {
			locations.value = await getAssetLocations()
		} catch {
			// toast already shown by API
		}
		return locations.value
	}

	/** Subscribe to live Socket.IO updates for register, verification and transfers; returns unsubscribe fn. */
	function subscribeRealtime(onChange) {
		const socket = acquireSocket(useBootStore().socket)
		const onRegister = () => {
			if (locations.value.length) loadLocations({ force: true })
			if (assetTypes.value.length) loadAssetTypes({ force: true })
			if (onChange) onChange()
			else loadSummary({ refresh: true })
		}
		const handler = () => {
			if (onChange) onChange()
			else loadSummary({ refresh: true })
		}
		socket.on(REGISTER_EVENT, onRegister)
		socket.on(VERIFICATION_EVENT, handler)
		socket.on(MOVEMENT_EVENT, handler)
		return () => {
			socket.off(REGISTER_EVENT, onRegister)
			socket.off(VERIFICATION_EVENT, handler)
			socket.off(MOVEMENT_EVENT, handler)
			releaseSocket()
		}
	}

	function reset() {
		summary.value = null
		summaryError.value = ""
		assetTypes.value = []
		locations.value = []
	}

	return {
		summary,
		summaryLoading,
		summaryError,
		assetTypes,
		locations,
		loadSummary,
		loadAssetTypes,
		loadLocations,
		subscribeRealtime,
		reset,
	}
})
