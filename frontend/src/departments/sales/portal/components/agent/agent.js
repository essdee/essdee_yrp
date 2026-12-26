import { formatNumber } from "@/components/list/format"

/** Fusion's daily points chart: two bars a day; heights are shares of the largest value, four ticks. */
export function getPointBars({ labels = [], series = [] } = {}) {
	const values = labels.map((_, index) => series.map((item) => item.values[index] ?? 0))
	const max = Math.max(1, ...values.flat())
	const step = Math.max(1, Math.ceil(max / 4))
	const top = step * Math.ceil(max / step)
	const bars = labels.map((date, index) => ({
		date,
		values: values[index],
		heights: values[index].map((value) => (Math.max(0, value) / top) * 100),
	}))
	const ticks = Array.from({ length: top / step + 1 }, (_, index) => top - index * step)
	return { bars, ticks, names: series.map((item) => item.name) }
}

/** Fusion's points card value: point totals with two decimals, the request count whole. */
export function getPointCardText(tile) {
	return formatNumber(tile.value, tile.precision ?? 2)
}

/** Fusion's chat bubble text. */
export function getMessageLabel(message) {
	if (message.message_type === "Chat") return message.chat_message || ""
	if (message.message_type === "Points Share") return `${message.from === "Customer" ? "Shared" : "Received"} ${message.points || 0} points`
	if (message.message_type === "Points Request") return `Requested ${message.points || 0} points`
	if (message.message_type === "NOC") return "NOC requested"
	return message.message_type || "Activity"
}

/** Fusion's bubble colours: customer chat in the accent, point messages green, requests by status. */
export function getMessageTone(message) {
	const isCustomer = message.from === "Customer"
	if (message.message_type === "Chat") return isCustomer ? "border-accent bg-accent text-ink-white" : "border-outline-gray-2 bg-surface-gray-2 text-ink-gray-8"
	if (message.message_type === "Points Share") return isCustomer ? "border-surface-green-3 bg-surface-green-3 text-ink-white" : "border-outline-green-2 bg-surface-green-1 text-ink-green-3"
	return { accepted: "border-outline-green-2 bg-surface-green-1 text-ink-green-3", rejected: "border-outline-red-2 bg-surface-red-1 text-ink-red-4" }[String(message.points_status || "").toLowerCase()] ?? "border-surface-amber-3 bg-surface-amber-1 text-ink-amber-3"
}

/** Fusion's request badge: Accepted green, Rejected red, else (Pending) amber; "Unknown" when none. */
export function getStatusColor(status) {
	return { Accepted: "green", Rejected: "red" }[status] ?? "orange"
}

/** Fusion's ascending/descending column sort over loaded rows. */
export function sortRows(rows, sort) {
	if (!sort) return rows
	const direction = sort.order === "desc" ? -1 : 1
	return [...rows].sort((a, b) => {
		const [left, right] = [a[sort.fieldname], b[sort.fieldname]]
		if (typeof left === "number" && typeof right === "number") return (left - right) * direction
		return String(left ?? "").localeCompare(String(right ?? "")) * direction
	})
}

/** Tracks the latest of overlapping loads: `next()` starts one, `isLatest(token)` drops a superseded answer. */
export function createLatest() {
	let latest = 0
	return { next: () => ++latest, isLatest: (token) => token === latest }
}
