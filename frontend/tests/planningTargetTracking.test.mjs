import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { planningReports } from "../src/departments/planning/reports/planningReportCatalog.js"
import {
	MAX_RANGE_DAYS,
	TARGET_TRACKING_DEPARTMENTS,
	achievedPctTone,
	applyDayTargetsToAllDates,
	applySavedTargetsToRows,
	computeTargetTrackingTotals,
	defaultPlannedFilters,
	defaultReportFilters,
	formatAchievedPct,
	formatReportSubtitle,
	formatTargetDate,
	groupPlannedRowsByDate,
	hasStyleBreakdown,
	isFutureIsoDate,
	isPartialDateRange,
	mergeGeneratedPlannedRows,
	plannedDayStatus,
	rangeDayCount,
	rowKey,
	rowStylesList,
	sameReportRequest,
	validateTargetTrackingFilters,
} from "../src/departments/planning/reports/targetTracking.js"

test("Target Tracking has exact 10 departments (Sewing Line 1..5, no Line 6)", () => {
	assert.equal(TARGET_TRACKING_DEPARTMENTS.length, 10)
	assert.deepEqual(TARGET_TRACKING_DEPARTMENTS, [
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
	])
})

test("default filters use all stored records for Report and Today for Planned Target, with 30-day custom range cap", () => {
	assert.equal(MAX_RANGE_DAYS, 30)

	const rep = defaultReportFilters()
	assert.equal(rep.mode, "date")
	assert.equal(rep.date, "")
	assert.equal(validateTargetTrackingFilters(rep, { allowDefault: true }), "")
	assert.equal(isPartialDateRange({ mode: "range", from_date: "2026-12-20", to_date: "" }), true)
	assert.equal(isPartialDateRange({ mode: "range", from_date: "", to_date: "2026-12-20" }), true)
	assert.equal(isPartialDateRange({ mode: "range", from_date: "2026-12-20", to_date: "2026-12-26" }), false)
	assert.equal(isPartialDateRange({ mode: "range", from_date: "", to_date: "" }), false)
	assert.equal(sameReportRequest({ mode: "default" }, { mode: "default" }), true)
	assert.equal(sameReportRequest({ mode: "date", date: "2026-12-26" }, { mode: "date", date: "2026-12-25" }), false)
	assert.equal(validateTargetTrackingFilters({ mode: "range", from_date: "2026-12-20", to_date: "" }, { allowDefault: true }), "")

	const planned = defaultPlannedFilters("2026-12-26")
	assert.equal(planned.mode, "date")
	assert.equal(planned.date, "2026-12-26")
	assert.equal(validateTargetTrackingFilters(planned), "")
})

test("formatReportSubtitle reflects all stored records span without 90-day assumption", () => {
	assert.equal(formatReportSubtitle({ mode: "default" }, []), "All Stored Records")
	assert.equal(
		formatReportSubtitle({ mode: "default" }, [{ date: "2026-12-29" }]),
		"29-12-2026",
	)
	assert.equal(
		formatReportSubtitle({ mode: "default" }, [
			{ date: "2026-12-29" },
			{ date: "2024-05-01" },
		]),
		"29-12-2026 – 01-05-2024",
	)
	assert.equal(
		formatReportSubtitle({ mode: "date", date: "2026-02-14" }, []),
		"14-02-2026",
	)
	assert.equal(
		formatReportSubtitle({ mode: "range", from_date: "2026-02-01", to_date: "2026-02-14" }, []),
		"14-02-2026 – 01-02-2026",
	)
})

test("mergeGeneratedPlannedRows updates generated styles while preserving unsaved draft targets", () => {
	const existing = [
		{
			target_date: "2026-12-29",
			department: "Auto Cutting",
			style: "",
			styles: [],
			planned_target: "15000",
			_initialTarget: "",
			_uid: "tt-1",
		},
		{
			target_date: "2026-12-29",
			department: "Finishing",
			style: "",
			styles: [],
			planned_target: "",
			_initialTarget: "",
			_uid: "tt-2",
		},
	]
	const generated = [
		{
			target_date: "2026-12-29",
			department: "Auto Cutting",
			style: "Tommy",
			styles: ["Tommy"],
			planned_target: null,
			is_generated: true,
		},
		{
			target_date: "2026-12-29",
			department: "Finishing",
			style: "Aishwarya, Lucy",
			styles: ["Aishwarya", "Lucy"],
			planned_target: 12000,
			is_generated: true,
		},
	]

	const merged = mergeGeneratedPlannedRows(existing, generated)
	assert.equal(merged.dirty, true)
	assert.equal(merged.rows[0].style, "Tommy")
	assert.equal(merged.rows[0].planned_target, "15000")
	assert.equal(merged.rows[0]._initialTarget, "")
	assert.equal(merged.rows[0]._uid, "tt-1")
	assert.equal(merged.rows[1].style, "Aishwarya, Lucy")
	assert.equal(merged.rows[1].planned_target, 12000)
	assert.equal(merged.rows[1]._initialTarget, "12000")

	// When no drafts were edited, merged result stays clean.
	const clean = mergeGeneratedPlannedRows([], generated)
	assert.equal(clean.dirty, false)
	assert.equal(clean.rows[0].planned_target, "")
	assert.equal(clean.rows[1].planned_target, 12000)
})

test("TargetTrackingReport.vue exposes Generate button without Load Dates, uses Report Mode dropdowns, uses auto-expiring toast, omits KPI cards, and keeps 3 Planned Target columns", () => {
	const source = readFileSync(
		new URL("../src/departments/planning/reports/TargetTrackingReport.vue", import.meta.url),
		"utf8",
	)
	assert.match(source, /label="Generate"/)
	assert.match(source, /v-if="effectiveCanGenerate"/)
	assert.match(source, /@submit\.prevent="submitPlannedFilters"/)
	assert.match(source, /v-else\s+type="button"\s+label="Load Targets"/)
	assert.match(source, /inactiveReport\.clear\(\)/)
	assert.match(source, /hasDateMismatch/)
	assert.match(source, /:disabled="targetsBusy"/)
	assert.match(source, /:disabled="targetsSaving"/)
	assert.match(source, /handlePlannedInputBlur/)
	assert.match(source, /clearPlannedTable/)
	assert.match(source, /the Planned Target table appears only after you click Generate\./)
	assert.doesNotMatch(source, /allPlannedDatesFuture/)
	assert.match(source, /if \(savedOk && hasDateMismatch\.value\)/)
	assert.match(source, /@click="generatePlannedTargets"/)
	assert.doesNotMatch(source, /label="Load Dates"/)
	assert.doesNotMatch(source, /<template #metrics>/)
	assert.match(source, /id="tt-report-mode"/)
	assert.match(source, /id="tt-planned-mode"/)
	assert.match(source, /useToast/)
	assert.doesNotMatch(source, /Target Tracking Generated|Planned Target Ready/)
	assert.match(source, /life:\s*severity === "success" \? 3000 : 5000/)
	assert.doesNotMatch(source, /background:\s*#f0fdfa/i)
	assert.match(source, /Open the Planned Target tab, select a date, and click Generate\./)
	assert.doesNotMatch(source, /90\s*days|90-day|DEFAULT_SNAPSHOT_DAYS/i)
	// Planned Target table columns remain unchanged: Department, Style, Planned Target.
	const plannedTableMatch = /class="finishing-table report-table tt-planned-table">[\s\S]*?<thead>([\s\S]*?)<\/thead>/.exec(source)
	assert.ok(plannedTableMatch)
	const headers = [...plannedTableMatch[1].matchAll(/<th[^>]*>([^<]+)<\/th>/g)].map(m => m[1].trim())
	assert.deepEqual(headers, ["Department", "Style", "Planned Target"])
})

test("future date detection and planned day status badges work accurately", () => {
	assert.equal(isFutureIsoDate("2026-12-30", "2026-12-29"), true)
	assert.equal(isFutureIsoDate("2026-12-29", "2026-12-29"), false)
	assert.equal(isFutureIsoDate("2026-12-28", "2026-12-29"), false)

	assert.equal(plannedDayStatus("2026-12-30", [{ is_generated: false, planned_target: "" }], "2026-12-29").key, "future")
	assert.equal(plannedDayStatus("2026-12-29", [{ is_generated: true, planned_target: "" }], "2026-12-29").key, "generated")
	assert.equal(plannedDayStatus("2026-12-29", [{ is_generated: false, planned_target: 1000 }], "2026-12-29").key, "planned")
	assert.equal(plannedDayStatus("2026-12-29", [{ is_generated: false, planned_target: "" }], "2026-12-29").key, "unconfigured")
})

test("filter validation enforces single date and at most 30 days for custom date range", () => {
	assert.equal(validateTargetTrackingFilters({ mode: "date", date: "2026-01-22" }), "")
	assert.notEqual(validateTargetTrackingFilters({ mode: "date", date: "" }), "")
	assert.equal(rangeDayCount("2026-01-01", "2026-01-30"), 30)
	assert.equal(
		validateTargetTrackingFilters({ mode: "range", from_date: "2026-01-01", to_date: "2026-01-30" }),
		"",
	)
	assert.match(
		validateTargetTrackingFilters({ mode: "range", from_date: "2026-01-01", to_date: "2026-01-31" }),
		new RegExp(`exceed ${MAX_RANGE_DAYS} days`),
	)
	assert.match(
		validateTargetTrackingFilters({ mode: "range", from_date: "2026-01-15", to_date: "2026-01-10" }),
		/cannot be after/,
	)
})

test("Achieved % color tone matches reference sheet (>= 90% pass, < 90% fail, null blank)", () => {
	assert.equal(achievedPctTone(117.6), "pass")
	assert.equal(achievedPctTone(90.0), "pass")
	assert.equal(achievedPctTone(89.9), "fail")
	assert.equal(achievedPctTone(0), "fail")
	assert.equal(achievedPctTone(null), "")
	assert.equal(formatAchievedPct(93.1), "93.1%")
	assert.equal(formatAchievedPct(null), "")
	assert.equal(formatTargetDate("2026-01-22"), "22-01-2026")
	assert.equal(formatTargetDate("2026-12-08"), "08-12-2026")
	assert.equal(formatTargetDate(""), "")
})

test("row helpers resolve consolidated single-row key, style list, and breakdown availability", () => {
	const row = {
		date: "2026-01-23",
		department: "Finishing",
		style: "Aishwarya, Lucy",
		styles: ["Aishwarya", "Lucy"],
		style_details: [{ style: "Aishwarya", total_qty: 9829, primary_values: ["36"], attributes: ["Colour"], rows: [] }],
	}
	assert.equal(rowKey(row), "2026-01-23|Finishing")
	assert.deepEqual(rowStylesList(row), ["Aishwarya", "Lucy"])
	assert.deepEqual(rowStylesList({ style: "Alpha, Beta" }), ["Alpha", "Beta"])
	assert.equal(hasStyleBreakdown(row), true)
	assert.equal(hasStyleBreakdown({ style_details: [] }), false)
})

test("applySavedTargetsToRows recomputes Diff and Achieved % for whole-department targets", () => {
	const reportRows = [
		{ date: "2026-01-23", department: "Finishing", style: "Aishwarya, Lucy", planned_target: 0, achieved_target: 16913, checking_op: null },
		{ date: "2026-01-23", department: "Sewing Line 1", style: "Roy", planned_target: 1300, achieved_target: 1125, checking_op: 852 },
	]
	const updated = applySavedTargetsToRows(reportRows, [
		{ target_date: "2026-01-23", department: "Finishing", planned_target: 15000 },
	])
	assert.equal(updated[0].planned_target, 15000)
	assert.equal(updated[0].diff, 1913)
	assert.equal(updated[0].achieved_pct, 112.8)
	assert.equal(updated[1].diff, -175)
	assert.equal(updated[1].achieved_pct, 86.5)

	const totals = computeTargetTrackingTotals(updated)
	assert.equal(totals.planned_target, 16300)
	assert.equal(totals.achieved_target, 18038)
	assert.equal(totals.checking_op, 852)
	assert.equal(totals.diff, 1738)
	assert.equal(totals.achieved_pct, 110.7)
})

test("applyDayTargetsToAllDates copies first day whole department targets across the range", () => {
	const rows = [
		{ target_date: "2026-01-22", department: "Auto Cutting", planned_target: 15000 },
		{ target_date: "2026-01-22", department: "Finishing", planned_target: 12000 },
		{ target_date: "2026-01-23", department: "Auto Cutting", planned_target: "" },
		{ target_date: "2026-01-23", department: "Finishing", planned_target: 4000 },
	]
	const copied = applyDayTargetsToAllDates(rows, "2026-01-22")
	assert.equal(copied[2].planned_target, 15000)
	assert.equal(copied[3].planned_target, 12000)
	assert.equal(groupPlannedRowsByDate(copied).length, 2)
})

test("Target Tracking is registered in Planning report catalog with canWrite and canGenerate props", () => {
	const reports = planningReports({
		production: { target_tracking: { can_read: true, can_write: true, can_generate: false } },
	})
	assert.equal(reports.length, 1)
	assert.equal(reports[0].value, "target-tracking")
	assert.equal(reports[0].label, "Target Tracking")
	assert.equal(reports[0].group, "Production / WIP")
	assert.deepEqual(reports[0].props, { canWrite: true, canGenerate: false })
	assert.ok(reports[0].component)
})
