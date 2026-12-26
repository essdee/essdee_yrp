import { getStep } from "@/components/sales-rep/sales-rep"

/** WhatsApp dashboard figures; `help` says how the server counts each one (docs/api/relay.md). `action` figures
 * need someone to act, so a value above zero shows red. */
export const NOW_CARDS = [
	{ key: "awaiting_reply", label: "Waiting reply", help: "Chats whose last message is from them" },
	{ key: "awaiting_over_24h", label: "Waiting > 24 h", help: "Waiting for more than 24 hours: the WhatsApp reply window is closed", action: true },
	{ key: "unread", label: "Unread", help: "Chats with a message that nobody has read or answered" },
	{ key: "open_tickets", label: "Open tickets", help: "Tickets in an open status" },
]

export const DAY_CARDS = [
	{ key: "chats_with_incoming", label: "Chats in", help: "Chats with a message from them" },
	{ key: "incoming", label: "Messages in", help: "Messages from them" },
	{ key: "replies", label: "Replies", help: "Messages a person sent from a chat" },
	{ key: "automated", label: "Automated", help: "Other messages we sent: campaigns, flows and notifications" },
	{ key: "failed", label: "Failed", help: "Messages we sent that failed", action: true },
	{ key: "windows_closed", label: "Missed windows", help: "Chats whose 24 hour reply window ended without a reply from a person", action: true },
	{ key: "tickets_opened", label: "Tickets opened", help: "Tickets created" },
	{ key: "tickets_closed", label: "Tickets closed", help: "Tickets moved to a closed status" },
]

/** Sums of each figure over the business type rows. */
export function sumRows(rows = [], keys = []) {
	return Object.fromEntries(keys.map((key) => [key, rows.reduce((sum, row) => sum + (row[key] ?? 0), 0)]))
}

/** The chosen day (the trend's last day) and the change of each figure since the day before. */
export function getDayCards(trend = []) {
	const [previous, day] = trend.slice(-2).length === 2 ? trend.slice(-2) : [null, trend.at(-1)]
	return DAY_CARDS.map((card) => {
		const value = day?.[card.key] ?? 0
		return { ...card, value, delta: previous ? value - (previous[card.key] ?? 0) : null }
	})
}

/** Grouped bars per day for `series` ([{ key, label, tone }]), as heights in percent of a rounded axis top. */
export function getGroupedBars(trend = [], series = []) {
	const largest = Math.max(0, ...trend.flatMap((day) => series.map((item) => day[item.key] ?? 0)))
	const step = getStep(Math.max(1, largest))
	const top = step * Math.max(1, Math.ceil(largest / step))
	return {
		ticks: Array.from({ length: top / step + 1 }, (_, index) => top - index * step),
		days: trend.map((day) => ({
			date: day.date,
			bars: series.map((item) => ({ ...item, value: day[item.key] ?? 0, height: ((day[item.key] ?? 0) / top) * 100 })),
		})),
	}
}

/** Members by replies (most first), each bar as a share of the most replies. */
export function getTeamBars(members = []) {
	const most = Math.max(0, ...members.map((member) => member.replies))
	return [...members]
		.sort((a, b) => b.replies - a.replies || b.open_tickets - a.open_tickets || a.full_name.localeCompare(b.full_name))
		.map((member) => ({ ...member, width: most ? (member.replies / most) * 100 : 0 }))
}
