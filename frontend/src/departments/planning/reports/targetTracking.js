/** Pure helpers for Planning -> Reports -> Target Tracking and Planned Target entry. */

import { formatDisplayDate } from "../../../utils/dateFormat.js"

export const MAX_RANGE_DAYS = 30

export const TARGET_TRACKING_DEPARTMENTS = [
	"Auto Cutting",
	"Manual Cutting",
	"Hand Cutting",
	"Finishing",
	"Packing",
	"Sewing Line 1",
	"Sewing Line 2",
	"Sewing Line 3",
	"Sewing Line 4",
	"Sewing Line 5",
]

function parseIsoDateUtc(iso) {
	const text = String(iso || "").trim()
	const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text)
	if (!match) return null
	const year = Number(match[1])
	const month = Number(match[2])
	const day = Number(match[3])
	const date = new Date(Date.UTC(year, month - 1, day))
	if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1 || date.getUTCDate() !== day) {
		return null
	}
	return date
}

export function defaultReportFilters() {
	return {
		mode: "date",
		date: "",
		from_date: "",
		to_date: "",
	}
}

export function defaultPlannedFilters(today) {
	return {
		mode: "date",
		date: today,
		from_date: today,
		to_date: today,
	}
}

export function rangeDayCount(fromDate, toDate) {
	const start = parseIsoDateUtc(fromDate)
	const end = parseIsoDateUtc(toDate)
	if (!start || !end) return 0
	return Math.floor((end.getTime() - start.getTime()) / 86_400_000) + 1
}

export function isPartialDateRange(filters = {}) {
	const mode = String(filters.mode || "date").trim().toLowerCase()
	if (mode !== "range") return false
	const hasFrom = Boolean(String(filters.from_date || "").trim())
	const hasTo = Boolean(String(filters.to_date || "").trim())
	return hasFrom !== hasTo
}

export function sameReportRequest(a, b) {
	if (!a || !b) return false
	return (
		String(a.mode || "") === String(b.mode || "")
		&& String(a.date || "") === String(b.date || "")
		&& String(a.from_date || "") === String(b.from_date || "")
		&& String(a.to_date || "") === String(b.to_date || "")
	)
}

export function validateTargetTrackingFilters(filters = {}, { allowDefault = false } = {}) {
	const mode = String(filters.mode || "date").trim().toLowerCase()
	if (mode === "date") {
		const dateVal = String(filters.date || "").trim()
		if (!dateVal) return allowDefault ? "" : "Select a valid Date."
		if (!parseIsoDateUtc(dateVal)) return "Select a valid Date."
		return ""
	}
	const fromVal = String(filters.from_date || "").trim()
	const toVal = String(filters.to_date || "").trim()
	if (!fromVal && !toVal) return allowDefault ? "" : "Select both From Date and To Date."
	if (allowDefault && (!fromVal || !toVal)) return ""
	const start = parseIsoDateUtc(fromVal)
	const end = parseIsoDateUtc(toVal)
	if (!start || !end) return "Select both From Date and To Date."
	if (start.getTime() > end.getTime()) return "From Date cannot be after To Date."
	const days = rangeDayCount(fromVal, toVal)
	if (days > MAX_RANGE_DAYS) return `Date range cannot exceed ${MAX_RANGE_DAYS} days (selected ${days} days).`
	return ""
}

export function formatTargetDate(iso) {
	return formatDisplayDate(iso, "")
}

export function formatTargetNumber(value, { blankWhenNull = false } = {}) {
	if (value === null || value === undefined || value === "") {
		return blankWhenNull ? "" : "0"
	}
	const numeric = Number(value)
	if (!Number.isFinite(numeric)) return blankWhenNull ? "" : "0"
	return numeric.toLocaleString(undefined, { maximumFractionDigits: 2 })
}

export function formatAchievedPct(value) {
	if (value === null || value === undefined || value === "") return ""
	const numeric = Number(value)
	if (!Number.isFinite(numeric)) return ""
	return `${numeric.toFixed(1)}%`
}

/** Color indication applies ONLY to Achieved % (never to Diff). Matches reference sheet (>= 90% green, < 90% red). */
export function achievedPctTone(value) {
	if (value === null || value === undefined || value === "") return ""
	const numeric = Number(value)
	if (!Number.isFinite(numeric)) return ""
	return numeric >= 90 ? "pass" : "fail"
}

export function rowKey(row = {}) {
	const date = String(row.date || row.target_date || "").trim()
	const dept = String(row.department || "").trim()
	return `${date}|${dept}`
}

export function rowStylesList(row = {}) {
	if (Array.isArray(row.styles) && row.styles.length) {
		return row.styles.map(style => String(style || "").trim()).filter(Boolean)
	}
	return String(row.style || "")
		.split(",")
		.map(style => style.trim())
		.filter(Boolean)
}

export function hasStyleBreakdown(row = {}) {
	return Array.isArray(row.style_details) && row.style_details.length > 0
}

function round(value, digits) {
	const factor = 10 ** digits
	return Math.round((Number(value || 0) + Number.EPSILON) * factor) / factor
}

function recomputeRowMetrics(row) {
	const planned = round(row.planned_target, 2)
	const achieved = round(row.achieved_target, 2)
	const diff = round(achieved - planned, 2)
	const achieved_pct = planned > 0 ? round((achieved / planned) * 100, 1) : null
	return { ...row, planned_target: planned, achieved_target: achieved, diff, achieved_pct }
}

export function computeTargetTrackingTotals(rows = []) {
	const planned = round(rows.reduce((sum, row) => sum + Number(row.planned_target || 0), 0), 2)
	const achieved = round(rows.reduce((sum, row) => sum + Number(row.achieved_target || 0), 0), 2)
	const hasChecking = rows.some(row => row.checking_op !== null && row.checking_op !== undefined && row.checking_op !== "")
	const checking = hasChecking
		? round(rows.reduce((sum, row) => sum + Number(row.checking_op || 0), 0), 2)
		: null
	const diff = round(achieved - planned, 2)
	const achieved_pct = planned > 0 ? round((achieved / planned) * 100, 1) : null
	return {
		planned_target: planned,
		achieved_target: achieved,
		checking_op: checking,
		diff,
		achieved_pct,
	}
}

export function applySavedTargetsToRows(reportRows = [], plannedEntries = []) {
	const bySlot = new Map()
	for (const entry of plannedEntries || []) {
		const date = String(entry.target_date || "").trim()
		const dept = String(entry.department || "").trim()
		const isBlank = entry.planned_target === null || entry.planned_target === undefined || entry.planned_target === ""
		const value = isBlank ? null : Number(entry.planned_target)
		bySlot.set(`${date}|${dept}`, value)
	}
	return reportRows.map(row => {
		const slotKey = rowKey(row)
		if (!bySlot.has(slotKey)) return recomputeRowMetrics(row)
		const nextTarget = bySlot.get(slotKey)
		return recomputeRowMetrics({
			...row,
			planned_target: nextTarget === null ? 0 : nextTarget,
			has_custom_target: nextTarget !== null,
		})
	})
}

export function groupPlannedRowsByDate(rows = []) {
	const groups = new Map()
	for (const row of rows) {
		const date = String(row.target_date || "")
		if (!groups.has(date)) groups.set(date, [])
		groups.get(date).push(row)
	}
	return [...groups.entries()].map(([date, dateRows]) => ({ date, rows: dateRows }))
}

export function applyDayTargetsToAllDates(rows = [], sourceDate = "") {
	const sourceTargets = new Map()
	for (const row of rows) {
		if (row.target_date === sourceDate) {
			sourceTargets.set(row.department, row.planned_target)
		}
	}
	if (!sourceTargets.size) return rows
	return rows.map(row => {
		if (row.target_date === sourceDate) return row
		if (!sourceTargets.has(row.department)) return row
		return { ...row, planned_target: sourceTargets.get(row.department) }
	})
}

export function normalizeTargetDraft(value) {
	if (value === null || value === undefined || value === "") return ""
	return String(value)
}

export function formatReportSubtitle(req = {}, rows = []) {
	if (req?.mode === "range" && req.from_date && req.to_date) {
		return `${formatTargetDate(req.to_date)} – ${formatTargetDate(req.from_date)}`
	}
	if (req?.mode === "date" && req.date) {
		return formatTargetDate(req.date)
	}
	const dates = (rows || []).map(row => String(row?.date || "").trim()).filter(Boolean)
	if (!dates.length) return "All Stored Records"
	const newest = dates[0]
	const oldest = dates[dates.length - 1]
	if (newest === oldest) return formatTargetDate(newest)
	return `${formatTargetDate(newest)} – ${formatTargetDate(oldest)}`
}

export function isFutureIsoDate(iso, today) {
	const target = parseIsoDateUtc(iso)
	const ref = parseIsoDateUtc(today)
	if (!target || !ref) return false
	return target.getTime() > ref.getTime()
}

export function plannedDayStatus(date, rows = [], today = "") {
	if (isFutureIsoDate(date, today)) {
		return { key: "future", label: "Future date", icon: "pi-clock", tone: "warn" }
	}
	if ((rows || []).some(row => Boolean(row?.is_generated))) {
		return { key: "generated", label: "Generated", icon: "pi-check-circle", tone: "success" }
	}
	const hasPlanned = (rows || []).some(
		row => row?.planned_target !== "" && row?.planned_target !== null && row?.planned_target !== undefined,
	)
	if (hasPlanned) {
		return { key: "planned", label: "Planned only", icon: "pi-sliders-h", tone: "info" }
	}
	return { key: "unconfigured", label: "Not generated", icon: "pi-minus-circle", tone: "muted" }
}

export function mergeGeneratedPlannedRows(existingRows = [], generatedRows = [], { makeUid = null } = {}) {
	const existingByKey = new Map()
	for (const row of existingRows || []) {
		existingByKey.set(rowKey(row), row)
	}
	let dirty = false
	const rows = (generatedRows || []).map((row, idx) => {
		const normalized = row.planned_target === null || row.planned_target === undefined ? "" : row.planned_target
		const serverDraft = normalizeTargetDraft(normalized)
		const prev = existingByKey.get(rowKey(row))
		const prevWasDirty = Boolean(prev) && normalizeTargetDraft(prev.planned_target) !== prev._initialTarget
		const plannedTarget = prevWasDirty ? prev.planned_target : normalized
		if (normalizeTargetDraft(plannedTarget) !== serverDraft) {
			dirty = true
		}
		return {
			...row,
			planned_target: plannedTarget,
			_initialTarget: serverDraft,
			_uid: prev?._uid || (makeUid ? makeUid() : `tt-gen-${idx + 1}`),
		}
	})
	return { rows, dirty }
}
