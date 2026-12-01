import { formatDisplayDate } from "../../../../utils/dateFormat.js"

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"]
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
const pad = (part) => String(part).padStart(2, "0")
export const isoDate = (year, month, day) => `${year}-${pad(month + 1)}-${pad(day)}`

export const monthTitle = (year, month) => `${MONTHS[month]} ${year}`

export function shiftMonth(year, month, step) {
	const total = year * 12 + month + step
	return { year: Math.floor(total / 12), month: total % 12 }
}

/** Weeks (Monday first) of one month; days outside the month are null, leave days carry their row. */
export function monthGrid(year, month, holidays) {
	const byDate = new Map(holidays.map((row) => [row.holiday_date, row]))
	const lead = (new Date(year, month, 1).getDay() + 6) % 7
	const length = new Date(year, month + 1, 0).getDate()
	const cells = Array.from({ length: lead }, () => null)
	for (let day = 1; day <= length; day += 1) {
		const date = isoDate(year, month, day)
		cells.push({ date, day, holiday: byDate.get(date) || null })
	}
	while (cells.length % 7) cells.push(null)
	return Array.from({ length: cells.length / 7 }, (_, week) => cells.slice(week * 7, week * 7 + 7))
}

const byDate = (left, right) => left.holiday_date.localeCompare(right.holiday_date)

/** Add `date` as a leave day, or remove it when it already is one. */
export function toggleLeaveDay(holidays, date) {
	if (holidays.some((row) => row.holiday_date === date)) return holidays.filter((row) => row.holiday_date !== date)
	return [...holidays, { holiday_date: date, description: "", weekly_off: 0 }].sort(byDate)
}

export function updateHoliday(holidays, date, values) {
	return holidays.map((row) => (row.holiday_date === date ? { ...row, ...values } : row))
}

export function holidaysInMonth(holidays, year, month) {
	const prefix = `${year}-${pad(month + 1)}-`
	return holidays.filter((row) => row.holiday_date.startsWith(prefix))
}

export function holidayPayload(holidays) {
	return holidays.map(({ holiday_date, description, weekly_off }) => ({ holiday_date, description: description || "", weekly_off: weekly_off ? 1 : 0 }))
}

export function dayCard(holiday) {
	return {
		title: formatDisplayDate(holiday.holiday_date),
		lines: [
			{ label: "Leave", value: holiday.description || "—" },
			{ label: "Type", value: holiday.weekly_off ? "Weekly off" : "Holiday" },
		],
	}
}
