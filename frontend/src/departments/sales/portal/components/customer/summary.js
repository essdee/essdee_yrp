import { ref } from "vue"
import { call } from "@/api/client"
import { useSessionStore } from "@/stores/session"
import { formatCurrency, formatDatetime } from "@/components/list/format"
import { toStatusView } from "./status"

const METHOD = "essdee_yrp_partner.api.customer.get_customer_summary"
const LABEL_MIN_PERCENT = 15
const NOT_AVAILABLE = "N/A"
const cache = new Map()
const CACHE_TTL_MS = 60_000
export const customerSummaryVersion = ref(0)

export function fetchCustomerSummary(customer, user) {
	const key = `${user}\u0000${customer}`
	if (!cache.has(key) || cache.get(key).expires <= Date.now()) {
		const request = call(METHOD, { customer }, { httpMethod: "GET", toastErrors: false })
		const cached = request.catch((error) => {
			if (cache.get(key)?.promise === cached) cache.delete(key)
			throw error
		})
		cache.set(key, { promise: cached, expires: Date.now() + CACHE_TTL_MS })
	}
	return cache.get(key).promise
}

/** Order Details: a click on a list row starts the customer card's request while the order itself loads. */
export function prefetchCustomerSummary(customer) {
	if (customer) fetchCustomerSummary(customer, useSessionStore().user).catch(() => {})
}

export function clearCustomerSummaries() {
	cache.clear()
	customerSummaryVersion.value += 1
}

export function getInitial(name) {
	return (name ?? "").trim().charAt(0).toUpperCase() || "C"
}

/** Black or white text, whichever reads on the range colour (Fusion luminance rule). */
export function getContrastColor(color) {
	const hex = (color ?? "").replace("#", "")
	if (hex.length !== 6) return "#000000"
	const [red, green, blue] = [0, 2, 4].map((start) => parseInt(hex.slice(start, start + 2), 16))
	return (0.299 * red + 0.587 * green + 0.114 * blue) / 255 > 0.5 ? "#000000" : "#ffffff"
}

/** Credit Range Distribution: one segment per range, coloured and labelled from Credit Settings. */
export function getRangeSegments(ranges, currency) {
	return (ranges ?? []).map((range) => ({
		key: range.range_type,
		label: range.label,
		color: range.color,
		amount: formatCurrency(range.amount, currency),
		percent: Number(range.percent) || 0,
		showLabel: range.percent > LABEL_MIN_PERCENT,
		textColor: getContrastColor(range.color),
	}))
}

/** Average days as Fusion shows them: the number, or N/A when zero or missing. */
const toDays = (value) => Number(value) || NOT_AVAILABLE

function getComparison(credit, money) {
	return [
		{ key: "outstanding", label: "Outstanding", current: money(credit.total_outstanding), previous: money(credit.previous_outstanding) },
		{ key: "avg_outstanding_days", label: "Avg Outstanding Days", current: toDays(credit.avg_outstanding_days), previous: toDays(credit.prev_avg_outstanding_days) },
		{ key: "turnover", label: "Turnover", current: money(credit.current_turnover), previous: money(credit.previous_turnover) },
		{ key: "paid", label: "Total Paid", current: money(credit.paid_total_amt), previous: money(credit.previous_total_paid_amt) },
		{ key: "avg_paid_days", label: "Avg Paid Days", current: toDays(credit.avg_paid_days), previous: toDays(credit.previous_avg_paid_days) },
	]
}

/** Widest text in characters, so a fit grid never squeezes a column below its content. */
export function getWidestText(values) {
	return Math.max(0, ...values.map((value) => String(value ?? "").length))
}

function getContact(contact) {
	if (!contact) return null
	const name = [contact.first_name, contact.last_name].filter(Boolean).join(" ")
	return { name, mobile: contact.mobile_no, phone: contact.phone, email: contact.email_id }
}

function getAddress(address) {
	if (!address) return null
	const place = [address.city, address.state].filter(Boolean).join(", ")
	const lastLine = [place, address.pincode].filter(Boolean).join(" - ")
	return { lines: [address.address_line1, address.address_line2, lastLine].filter(Boolean), phone: address.phone }
}

export function toCustomerView(summary) {
	const credit = summary.credit ?? {}
	const money = (value) => formatCurrency(value, summary.currency)
	return {
		name: summary.customer_name || summary.customer,
		initial: getInitial(summary.customer_name || summary.customer),
		salesPartner: summary.sales_partner_name || summary.sales_partner || "",
		city: summary.city || "",
		status: toStatusView(summary.status),
		credit: [
			{ key: "credit_limit", label: "Credit Limit", value: money(summary.credit_limit) },
			{ key: "outstanding", label: "Current Outstanding", value: money(credit.total_outstanding), isDanger: Number(credit.total_outstanding) > 0 },
			{ key: "avg_outstanding_days", label: "Avg Outstanding Days", value: toDays(credit.avg_outstanding_days) },
		],
		ranges: getRangeSegments(summary.ranges, summary.currency),
		comparison: getComparison(credit, money),
		lastUpdated: summary.last_updated ? formatDatetime(summary.last_updated) : NOT_AVAILABLE,
		standingInstruction: summary.standing_instruction || "",
		contact: getContact(summary.contact),
		address: getAddress(summary.address),
	}
}

/** "Credit: Warning" and "Payment: Clear" chips; Fusion shows one only when a Credit Settings range has the status. */
export function getStatusChips(summary) {
	return [
		["credit", "Credit"],
		["payment", "Payment"],
	]
		.filter(([key]) => summary.status?.[key]?.color)
		.map(([key, label]) => ({ key, text: `${label}: ${summary.status[key].label}`, color: summary.status[key].color }))
}

/** Rows of the order screen's "12-month credit context" table (Fusion CustomerOrderContext). */
export function getCreditContextRows(summary) {
	const credit = summary.credit ?? {}
	const money = (value) => formatCurrency(value, summary.currency)
	return [
		{ label: "Outstanding", current: money(credit.total_outstanding), previous: money(credit.previous_outstanding) },
		{ label: "Avg. outstanding days", current: credit.avg_outstanding_days, previous: credit.prev_avg_outstanding_days },
		{ label: "Turnover", current: money(credit.current_turnover), previous: money(credit.previous_turnover) },
		{ label: "Paid amount", current: money(credit.paid_total_amt), previous: money(credit.previous_total_paid_amt) },
		{ label: "Avg. payment days", current: credit.avg_paid_days, previous: credit.previous_avg_paid_days },
	]
}
