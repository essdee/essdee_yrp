const pad = (value) => String(value).padStart(2, "0")

export function toIsoDate(date) {
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Today shifted by whole years, months and days, as YYYY-MM-DD. A shorter target month keeps its last day
 * (31 March less a month is 28 February), as desk `frappe.datetime.add_months`. */
export function shiftToday({ years = 0, months = 0, days = 0 } = {}, today = new Date()) {
	const year = today.getFullYear() + years
	const month = today.getMonth() + months
	const lastDay = new Date(year, month + 1, 0).getDate()
	return toIsoDate(new Date(year, month, Math.min(today.getDate(), lastDay) + days))
}

/** First day of the current month, as YYYY-MM-DD (desk `frappe.datetime.month_start`). */
export function monthStart(today = new Date()) {
	return toIsoDate(new Date(today.getFullYear(), today.getMonth(), 1))
}

/** Start of the Indian financial year (1 April) holding today, as YYYY-MM-DD (Fusion Supplier Ledger). */
export function financialYearStart(today = new Date()) {
	const year = today.getMonth() >= 3 ? today.getFullYear() : today.getFullYear() - 1
	return `${year}-04-01`
}
