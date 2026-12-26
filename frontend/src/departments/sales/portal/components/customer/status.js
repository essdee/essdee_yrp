import { computed, ref, shallowRef, toValue, triggerRef, watch } from "vue"
import { call } from "@/api/client"
import { useSessionStore } from "@/stores/session"

const METHOD = "essdee_yrp_partner.api.customer.get_customer_statuses"
/** A burst of `partner_customer_update` events (a nightly credit run) becomes one reload. */
export const RELOAD_DELAY_MS = 1000

/** Fusion CustomerTooltip status keys: Lucide glyph, label and fixed list colour. */
export const STATUS_ICONS = {
	"sd-full-clear": { glyph: "star", label: "Full Clear", color: "#059669" },
	"sd-clear": { glyph: "checkMark", label: "Clear", color: "#059669" },
	"sd-warning": { glyph: "flag", label: "Warning", color: "#d97706" },
	"sd-full-tight": { glyph: "wrench", label: "Full Tight", color: "#dc2626" },
	"sd-stop": { glyph: "ban", label: "Stop", color: "#dc2626" },
	"solid-info": { glyph: "circleInfo", label: "Not Set", color: "#9e9e9e" },
}
export const NOT_SET = "solid-info"

export const customerStatusVersion = ref(0)
/** Customer -> status for the signed-in session; a customer the user may not read has no entry (no icons). */
const statuses = shallowRef(new Map())
let loadedFor = null
let request = null
let reloadTimer = null

/** Glyph, label and colour for a status; the Credit Settings range colour wins when present. */
export function getStatusIcon(status) {
	const key = STATUS_ICONS[status?.key] ? status.key : NOT_SET
	const fallback = STATUS_ICONS[key]
	return {
		key,
		glyph: fallback.glyph,
		label: status?.label || fallback.label,
		color: status?.color || fallback.color,
	}
}

export function toStatusView(status) {
	return status ? { credit: getStatusIcon(status.credit), payment: getStatusIcon(status.payment) } : null
}

/** The reply sends each shared status once: `{statuses: [view], customers: {name: [credit, payment]}}`. */
export function toStatusMap({ statuses: views = [], customers = {} } = {}) {
	return new Map(Object.entries(customers).map(([name, [credit, payment]]) => [name, { credit: views[credit], payment: views[payment] }]))
}

const getSessionKey = (session) => `${session.user}\u0000${session.generation}`

/** Every readable customer's status in one request, once per session (and after an invalidation). */
export function loadCustomerStatuses(session = useSessionStore()) {
	const key = getSessionKey(session)
	if (loadedFor === key) return request
	loadedFor = key
	const version = customerStatusVersion.value
	request = call(METHOD, {}, { httpMethod: "GET" }).then(
		(result) => {
			if (version !== customerStatusVersion.value) return
			statuses.value = toStatusMap(result)
		},
		() => {
			if (version === customerStatusVersion.value) loadedFor = null
		},
	)
	return request
}

/** A fresher status (from the hover card) replaces the stored one for every name on screen. */
export function setCustomerStatus(customer, status) {
	statuses.value.set(customer, status)
	triggerRef(statuses)
}

/** Session change: forget the map; mounted names load the new session's map. */
export function clearCustomerStatuses() {
	clearTimeout(reloadTimer)
	statuses.value = new Map()
	loadedFor = null
	customerStatusVersion.value += 1
}

/** Status change pushed over Socket.IO: reload once after the burst, keeping the shown icons meanwhile. */
export function refreshCustomerStatuses() {
	clearTimeout(reloadTimer)
	reloadTimer = setTimeout(() => {
		loadedFor = null
		customerStatusVersion.value += 1
	}, RELOAD_DELAY_MS)
}

/** Credit and payment status of a customer from the session map; null until loaded or if unreadable. */
export function useCustomerStatus(customer) {
	const session = useSessionStore()
	watch(
		() => [Boolean(toValue(customer)), session.user, session.generation, customerStatusVersion.value],
		([hasCustomer]) => hasCustomer && loadCustomerStatuses(session),
		{ immediate: true },
	)
	return computed(() => {
		const name = toValue(customer)
		return name ? toStatusView(statuses.value.get(name)) : null
	})
}
