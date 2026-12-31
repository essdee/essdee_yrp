/** Audit > Process helpers shared by the dashboard, the process audit and its findings. */
export const PROCESS_AUDIT = "EYP Process Audit"
export const FINDING = "EYP Audit Finding"
export const RISKS = ["Minor", "Major", "Critical"]
export const FINDING_STATUSES = ["Open", "In Progress", "Closed"]

const pad = (value) => String(value).padStart(2, "0")
const toIso = (date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`

/** "2026-11" for the month of `today`, the dashboard's default. */
export const getCurrentMonth = (today = new Date()) => `${today.getFullYear()}-${pad(today.getMonth() + 1)}`

/** The month picker's options: this month and the 23 before it, newest first, e.g. `{ value: "2026-11", label: "Nov 2026" }`. */
export function getMonthOptions(today = new Date()) {
	return Array.from({ length: 24 }, (_, index) => {
		const date = new Date(today.getFullYear(), today.getMonth() - index, 1)
		return { value: getCurrentMonth(date), label: date.toLocaleString("en-GB", { month: "short", year: "numeric" }) }
	})
}

/** A "YYYY-MM" month as its first and last date. */
export function getMonthRange(month) {
	const [year, index] = String(month).split("-").map(Number)
	if (!year || !index) return { from_date: "", to_date: "" }
	return { from_date: toIso(new Date(year, index - 1, 1)), to_date: toIso(new Date(year, index, 0)) }
}

/** Amounts are in lakhs: "₹1.25 L"; nothing reads "₹0 L". */
export function formatLakhs(value) {
	const amount = Number(value) || 0
	return `₹${amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })} L`
}

/** A short audit period for phone cards: "Nov 2026" for a whole calendar month, else "01 Nov – 15 Dec 2026"
 * (each date keeps its year when the years differ). */
export function formatPeriod(from, to) {
	if (!from || !to) return from || to || ""
	const [start, end] = [from, to].map((value) => new Date(`${String(value).slice(0, 10)}T00:00:00`))
	const month = { month: "short", year: "numeric" }
	const range = getMonthRange(String(from).slice(0, 7))
	if (range.from_date === String(from).slice(0, 10) && range.to_date === String(to).slice(0, 10)) return start.toLocaleString("en-GB", month)
	const sameYear = start.getFullYear() === end.getFullYear()
	const startText = start.toLocaleString("en-GB", { day: "2-digit", month: "short", ...(sameYear ? {} : { year: "numeric" }) })
	return `${startText} – ${end.toLocaleString("en-GB", { day: "2-digit", month: "short", year: "numeric" })}`
}
