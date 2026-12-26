import { itemKey } from "../process"

export const REASONS = ["Stock Not Available", "Late Payment", "Scheduled", "Hold By Agent", "Hold By Party", "Others"]
/** The server needs comments for these; Fusion asked only for Others, so the other two failed on the server. */
const NEEDS_COMMENTS = new Set(["Others", "Hold By Agent", "Hold By Party"])

/** Fusion's submit checks in order: the warning toast `[title, detail]`, or null when the form is complete. */
export function getCategorisationWarning(form) {
	if (!form.reason) return ["Reason required"]
	if (form.reason === "Scheduled" && !form.scheduledDate) return ["Scheduled date required"]
	if (NEEDS_COMMENTS.has(form.reason) && !form.comments.trim()) return ["Comments required", "Provide comments for the selected reason."]
	return null
}

/** The selected lines as the server takes them: each order with every row of its selected lines. */
export function toCategorisationLines(items) {
	return items.map((item) => ({ order: item.order, rows: Object.values(item.rows ?? {}) }))
}

/** Tick or untick every line of one customer. */
export function setGroupSelection(selected, group, checked) {
	const next = new Set(selected)
	for (const item of group.items) checked ? next.add(itemKey(item)) : next.delete(itemKey(item))
	return [...next]
}

export function isGroupSelected(selected, group) {
	const keys = new Set(selected)
	return group.items.length > 0 && group.items.every((item) => keys.has(itemKey(item)))
}
