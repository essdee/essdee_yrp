import { onBeforeUnmount } from "vue"
import { useBootStore } from "@/stores/boot"
import { invalidatePrefetches } from "../../portalListPrefetch.js"
import { acquireSocket, releaseSocket } from "./socket"

const DELAY = 300
/** Views listening per doctype: the shared socket leaves the doctype room only with the last of them. */
const listeners = new Map()

/** Socket.IO only: Frappe's standard `list_update` / `doc_update` for `doctype` (the `doctype:<doctype>` room), or a
 * reconnect (events may have been missed), calls `onChange` once; a burst of events within DELAY reads once. With
 * `name` (a getter), events of other documents of the doctype are ignored. */
export function useDoctypeUpdates(doctype, onChange, { name } = {}) {
	const socket = acquireSocket(useBootStore().socket)
	listeners.set(doctype, (listeners.get(doctype) ?? 0) + 1)
	let hasConnected = Boolean(socket.connected)
	let timer = null
	const schedule = () => {
		invalidatePrefetches()
		clearTimeout(timer)
		timer = setTimeout(onChange, DELAY)
	}
	const onEvent = (event) => {
		if (event?.doctype === doctype && (!name || event.name === name())) schedule()
	}
	const onConnect = () => {
		socket.emit("doctype_subscribe", doctype)
		if (hasConnected) schedule()
		hasConnected = true
	}
	socket.on("connect", onConnect)
	socket.on("list_update", onEvent)
	socket.on("doc_update", onEvent)
	if (socket.connected) socket.emit("doctype_subscribe", doctype)
	onBeforeUnmount(() => {
		clearTimeout(timer)
		const left = (listeners.get(doctype) ?? 1) - 1
		if (left) listeners.set(doctype, left)
		else {
			listeners.delete(doctype)
			socket.emit("doctype_unsubscribe", doctype)
		}
		socket.off("connect", onConnect)
		socket.off("list_update", onEvent)
		socket.off("doc_update", onEvent)
		releaseSocket()
	})
}
