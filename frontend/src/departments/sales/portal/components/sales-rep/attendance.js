import { formatDate } from "@/components/list/format"
import { captureScreenshot } from "@/utils/screenshot"

export const IDENTITY_COLUMNS = [
	{ key: "hrms_id", label: "HRMS ID", width: 144 },
	{ key: "name", label: "Sales Person ID", width: 176 },
	{ key: "sales_person_name", label: "Name", width: 208 },
]

export function attendanceColumns(dates, pinned) {
	const columns = [...IDENTITY_COLUMNS, ...dates.map((date) => ({ key: date, label: formatDate(date), date: true, width: 120 })), { key: "total_present", label: "Present Days", width: 128 }]
	let left = 0
	return [...columns.filter((c) => pinned.has(c.key)), ...columns.filter((c) => !pinned.has(c.key))].map((c) => {
		const column = { ...c, pinned: pinned.has(c.key), left }
		if (column.pinned) left += c.width
		return column
	})
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]

/** Present means a check-in on a day not marked NA, as the report's P. */
export function isPresent(attendance) {
	return Boolean(attendance?.check_in) && attendance.status !== "NA"
}

function toDate(value) {
	return new Date(`${value}T00:00:00`)
}

function toKey(date) {
	return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`
}

/** Fusion's buildRangeGrid: whole Monday-Sunday weeks around the range; days outside it are blank, the 1st of a
 * month and the first cell carry the month, and days after `today` have no status. */
export function buildCalendar(from, to, attendance = {}, boxes = {}, today = "") {
	if (!from || !to || from > to) return []
	const start = toDate(from)
	start.setDate(start.getDate() - ((start.getDay() + 6) % 7))
	const end = toDate(to)
	end.setDate(end.getDate() + 6 - ((end.getDay() + 6) % 7))
	const cells = []
	for (const day = start; day <= end; day.setDate(day.getDate() + 1)) {
		const date = toKey(day)
		const cell = { date, day: day.getDate(), month: day.getDate() === 1 || !cells.length ? MONTHS[day.getMonth()] : "", outOfRange: date < from || date > to }
		if (!cell.outOfRange) {
			const row = attendance[date]
			Object.assign(cell, { attendance: row, boxes: boxes[date] || 0, isToday: date === today, status: date > today ? "future" : isPresent(row) ? "present" : "absent" })
		}
		cells.push(cell)
	}
	return cells
}

function clockParts(value) {
	return String(value || "").trim().split(/[ T]/).at(-1).split(":").map(Number)
}

export function attendanceTime(value) {
	if (!value) return ""
	const [hours, minutes] = clockParts(value)
	return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${hours >= 12 ? "PM" : "AM"}`
}

/** Fusion compares displayed clock minutes, ignoring seconds and non-positive/overnight intervals. */
export function workingHours(attendance) {
	if (!attendance?.check_in || !attendance?.check_out) return ""
	const [ih, im] = clockParts(attendance.check_in)
	const [oh, om] = clockParts(attendance.check_out)
	const minutes = oh * 60 + om - ih * 60 - im
	if (!(minutes > 0)) return ""
	return `${Math.floor(minutes / 60)}h${minutes % 60 ? ` ${minutes % 60}m` : ""}`
}

/** The screenshot writer consumes inline styles; copy computed styles without altering the live UI. */
export async function captureAttendance(node) {
	if (!node) return
	const clone = node.cloneNode(true)
	const source = [node, ...node.querySelectorAll("*")]
	const targets = [clone, ...clone.querySelectorAll("*")]
	for (const [index, element] of source.entries()) {
		const styles = getComputedStyle(element)
		for (const property of styles) targets[index].style.setProperty(property, styles.getPropertyValue(property))
	}
	Object.assign(clone.style, { position: "fixed", left: "-100000px", width: `${node.scrollWidth}px` })
	document.body.appendChild(clone)
	try { await captureScreenshot(clone, "attendance.png") } finally { clone.remove() }
}
