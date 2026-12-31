import { NO_GROUPS } from "@/config/reports/sales-rep"

/** The ordered "Group by" keys of a chips value ("a,b", or "none"/empty for none). */
export function parseGroups(value) {
	return !value || value === NO_GROUPS ? [] : value.split(",")
}

/** Fusion's chip toggle: a selected chip leaves the order, a new one joins at the end. */
export function toggleGroup(value, key, emptyValue = NO_GROUPS) {
	const groups = parseGroups(value)
	const next = groups.includes(key) ? groups.filter((group) => group !== key) : [...groups, key]
	return next.length ? next.join(",") : emptyValue
}

/** A summary tile's value by key (0 when the run has none yet). */
export function getTileValue(summary = [], key) {
	return summary.find((tile) => tile.key === key)?.value ?? 0
}

/** ECharts' value axis: about five whole-number steps of 1, 2, 3 or 5 times a power of ten. */
export function getStep(max) {
	const raw = max / 5
	const magnitude = 10 ** Math.floor(Math.log10(raw))
	const ratio = raw / magnitude
	const nice = ratio < 1.5 ? 1 : ratio < 2.5 ? 2 : ratio < 4 ? 3 : ratio < 7 ? 5 : 10
	return Math.max(1, nice * magnitude)
}

/** Fusion's daily stacked bar charts (Attendance, Visits): one bar per day with `series` stacked bottom up,
 * heights as shares of the axis top. */
export function getStackedBars(dates = [], series = []) {
	const totals = dates.map((_, index) => series.reduce((sum, item) => sum + (item.values[index] ?? 0), 0))
	const step = getStep(Math.max(1, ...totals))
	const top = step * Math.max(1, Math.ceil(Math.max(...totals, 0) / step))
	const bars = dates.map((date, index) => ({
		date,
		segments: series.map((item) => ({ ...item, value: item.values[index] ?? 0, height: ((item.values[index] ?? 0) / top) * 100 })),
	}))
	const ticks = Array.from({ length: top / step + 1 }, (_, index) => top - index * step)
	return { bars, ticks }
}

/** Fusion's Category Breakdown: rows by boxes (largest first), bars relative to the largest, share of the total. */
export function getCategoryRows(categories = []) {
	const total = categories.reduce((sum, category) => sum + category.boxes, 0)
	const max = Math.max(0, ...categories.map((category) => category.boxes))
	const rows = categories
		.filter((category) => category.boxes > 0)
		.sort((a, b) => b.boxes - a.boxes)
		.map((category) => ({
			...category,
			width: max ? (category.boxes / max) * 100 : 0,
			percentage: total ? (category.boxes / total) * 100 : 0,
		}))
	return { rows, total }
}

/** The Visit Breakdown donut: With Order then Without Order as fractions of the circle. */
export function getDonutSegments(withOrder, withoutOrder) {
	const total = withOrder + withoutOrder
	if (!total) return []
	return [
		{ key: "with", label: "With Order", value: withOrder, start: 0, share: withOrder / total },
		{ key: "without", label: "Without Order", value: withoutOrder, start: withOrder / total, share: withoutOrder / total },
	]
}

/** Google Maps link for a visit's point. */
export function getMapUrl(location) {
	return location ? `https://www.google.com/maps?q=${location.latitude},${location.longitude}` : ""
}
