import { onBeforeUnmount, watch } from "vue"
import { acquireSocket, releaseSocket } from "@/realtime/socket"
import { useBootStore } from "@/stores/boot"
import { useSessionStore } from "@/stores/session"
import { clearCustomerStatuses, refreshCustomerStatuses } from "./status"
import { clearCustomerSummaries } from "./summary"

/** Credit figures in the hover card move with these; statuses change only with the stored Customer status. */
const SUMMARY_DOCTYPES = new Set(["Customer", "Sales Invoice", "Payment Entry", "Journal Entry", "EYP Customer Status Update Log"])
const STATUS_DOCTYPES = new Set(["Customer", "EYP Customer Status Update Log"])

export function invalidateCustomerData() {
	clearCustomerSummaries()
	clearCustomerStatuses()
}

function onCustomerChange() {
	clearCustomerSummaries()
	refreshCustomerStatuses()
}

/** Socket.IO only: a relevant change, or a reconnect (events may have been missed), re-reads once. */
export function listenForCustomerChanges(socket) {
	let hasConnected = socket.connected
	const changed = (event) => {
		if (STATUS_DOCTYPES.has(event?.doctype)) onCustomerChange()
		else if (SUMMARY_DOCTYPES.has(event?.doctype)) clearCustomerSummaries()
	}
	const connect = () => {
		if (hasConnected) onCustomerChange()
		hasConnected = true
	}
	socket.on("connect", connect)
	socket.on("list_update", changed)
	socket.on("doc_update", changed)
	socket.on("partner_customer_update", onCustomerChange)
	return () => {
		socket.off("connect", connect)
		socket.off("list_update", changed)
		socket.off("doc_update", changed)
		socket.off("partner_customer_update", onCustomerChange)
	}
}

export function useCustomerLiveUpdates() {
	const session = useSessionStore()
	const boot = useBootStore()
	let cleanup = null
	const stop = watch(() => [session.user, session.generation, boot.socket], () => {
		cleanup?.()
		cleanup = null
		invalidateCustomerData()
		if (!session.isLoggedIn || !boot.socket) return
		const dispose = listenForCustomerChanges(acquireSocket(boot.socket))
		cleanup = () => { dispose(); releaseSocket() }
	}, { immediate: true, flush: "sync" })
	onBeforeUnmount(() => { stop(); cleanup?.() })
}
