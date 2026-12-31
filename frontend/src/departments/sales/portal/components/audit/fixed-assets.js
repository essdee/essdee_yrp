import { onBeforeUnmount } from "vue"
import { acquireSocket, releaseSocket } from "@/realtime/socket"
import { useBootStore } from "@/stores/boot"

export const ASSET_VERIFICATION = "EYP Asset Verification"
export const ASSET_VERIFICATION_ITEM = "EYP Asset Verification Item"
export const ASSET_MOVEMENT = "EYP Asset Movement"
export const ASSET_RESULTS = ["Found", "Not Found", "Moved", "Damaged / Scrap"]
export const ASSET_CONDITIONS = ["Running", "Idle", "Not working", "Under repair", "Scrap"]
export const ASSET_MAPPING_STATUSES = ["Mapped", "Unmapped", "New Code"]
export const ASSET_TAG_CHECKS = ["Present & matches", "Missing", "Mismatch"]
export const ASSET_MOVEMENT_PURPOSES = ["Internal Transfer", "Outward Disposal"]

export const VERIFICATION_EVENT = "fixed_asset_verification_update"
export const REGISTER_EVENT = "fixed_asset_register_update"
export const MOVEMENT_EVENT = "fixed_asset_movement_update"
const DELAY = 250

function subscribeSocketEvent(event, onChange, matches = () => true) {
	const socket = acquireSocket(useBootStore().socket)
	let hasConnected = Boolean(socket.connected)
	let timer = null
	const schedule = () => {
		clearTimeout(timer)
		timer = setTimeout(onChange, DELAY)
	}
	const onEvent = (payload) => {
		if (!payload || matches(payload)) schedule()
	}
	const onConnect = () => {
		if (hasConnected) schedule()
		hasConnected = true
	}
	socket.on("connect", onConnect)
	socket.on(event, onEvent)
	onBeforeUnmount(() => {
		clearTimeout(timer)
		socket.off("connect", onConnect)
		socket.off(event, onEvent)
		releaseSocket()
	})
}

export function useAssetVerificationUpdates(onChange, matches) {
	return subscribeSocketEvent(VERIFICATION_EVENT, onChange, matches)
}

export function useAssetRegisterUpdates(onChange) {
	return subscribeSocketEvent(REGISTER_EVENT, onChange)
}

export function useAssetMovementUpdates(onChange, matches = () => true) {
	return subscribeSocketEvent(MOVEMENT_EVENT, onChange, matches)
}
