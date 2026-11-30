import assert from "node:assert/strict"
import test from "node:test"

import { PLANNING_WORKSPACES, visiblePlanningWorkspaces } from "../src/departments/planning/planningViews.js"
import { departments, getWorkspacePaths } from "../src/departments/registry.js"
import { cellText, cellTone, getSheetColumns, stepCard } from "../src/departments/planning/time-and-action/sheet/sheetColumns.js"
import {
	arrangeColumns, emptySheetLayout, frozenOffsets, isLayoutCustomized, moveColumn, parseSheetLayout, setFrozen, setVisible,
} from "../src/departments/planning/time-and-action/sheet/sheetLayout.js"

const steps = [{ action: "CUTTING" }, { action: "SEWING" }]
const columns = getSheetColumns(steps)
const keys = (list) => list.map((column) => column.key)
const visibleKeys = (layout) => keys(arrangeColumns(columns, layout))

test("Planning shows a Time and Action card right after Time and Action Update", () => {
	const cardKeys = PLANNING_WORKSPACES.map((item) => item.key)
	assert.equal(cardKeys.indexOf("time_and_action_sheet"), cardKeys.indexOf("time_and_action_update") + 1)
	assert.deepEqual(visiblePlanningWorkspaces({ time_and_action_sheet: { can_read: true } }).map((item) => item.label), ["Time and Action"])
	const paths = getWorkspacePaths(departments.find((item) => item.key === "planning"))
	assert.deepEqual(paths.time_and_action_sheet, ["/planning/time-and-action"])
})

test("each action gets planned, rescheduled, actual and diff columns between the lot facts and status", () => {
	const all = keys(columns)
	assert.equal(all[0], "lot")
	assert.deepEqual(all.filter((key) => key.startsWith("CUTTING::")), ["CUTTING::planned", "CUTTING::rescheduled", "CUTTING::actual", "CUTTING::diff"])
	assert.ok(all.indexOf("SEWING::planned") > all.indexOf("CUTTING::diff"))
	assert.ok(all.indexOf("status") > all.indexOf("SEWING::diff"))
	assert.equal(columns.find((column) => column.key === "CUTTING::actual").group, "CUTTING")
})

test("default layout hides the optional columns and freezes nothing", () => {
	const shown = visibleKeys(emptySheetLayout())
	assert.ok(shown.includes("lot") && shown.includes("CUTTING::actual"))
	assert.ok(!shown.includes("CUTTING::rescheduled") && !shown.includes("fabric"))
	assert.ok(arrangeColumns(columns, emptySheetLayout()).every((column) => !column.frozen))
})

test("frozen columns move to the left in their own order and get sticky offsets", () => {
	let layout = setFrozen(emptySheetLayout(), "status", true)
	layout = setFrozen(layout, "item", true)
	const arranged = arrangeColumns(columns, layout)
	assert.deepEqual(keys(arranged.slice(0, 2)), ["item", "status"])
	assert.deepEqual(arranged.slice(0, 3).map((column) => column.frozen), [true, true, false])
	const offsets = frozenOffsets(arranged)
	assert.equal(offsets.item, 0)
	assert.equal(offsets.status, arranged[0].width)
	assert.equal(offsets.lot, undefined)
	assert.equal(arranged[1].lastFrozen, true)
})

test("dragging a column drops it before the target and keeps hidden columns in place", () => {
	const layout = moveColumn(columns, emptySheetLayout(), "status", "lot")
	assert.equal(visibleKeys(layout)[0], "status")
	assert.deepEqual(visibleKeys(moveColumn(columns, layout, "lot", "status")).slice(0, 2), ["lot", "status"])
	assert.equal(layout.order.length, columns.length)
})

test("hide and show override the column default", () => {
	const hidden = setVisible(emptySheetLayout(), "lot", false)
	assert.ok(!visibleKeys(hidden).includes("lot"))
	assert.ok(visibleKeys(setVisible(hidden, "CUTTING::rescheduled", true)).includes("CUTTING::rescheduled"))
	assert.equal(isLayoutCustomized(hidden), true)
	assert.equal(isLayoutCustomized(emptySheetLayout()), false)
})

test("a column missing from a saved order stays after the column it followed", () => {
	const saved = { ...emptySheetLayout(), order: ["item", "lot"] }
	const shown = visibleKeys(saved)
	assert.deepEqual(shown.slice(0, 2), ["item", "season"])
	assert.ok(shown.includes("lot") && shown.includes("CUTTING::planned"))
})

test("saved layouts are parsed defensively", () => {
	assert.deepEqual(parseSheetLayout(null), emptySheetLayout())
	assert.deepEqual(parseSheetLayout({ order: "x", visibility: [], frozen: {} }), emptySheetLayout())
	assert.deepEqual(parseSheetLayout({ order: ["lot"], visibility: { lot: false }, frozen: ["lot"] }), { order: ["lot"], visibility: { lot: false }, frozen: ["lot"] })
})

test("dates show as DD-MM-YYYY and empty cells stay blank", () => {
	const row = { qty: 32469, start_date: "2026-06-11", steps: { CUTTING: { planned: "2026-07-03", actual: null, diff: 0 } } }
	const byKey = Object.fromEntries(columns.map((column) => [column.key, column]))
	assert.equal(cellText(byKey["CUTTING::planned"], row), "03-07-2026")
	assert.equal(cellText(byKey["CUTTING::actual"], row), "")
	assert.equal(cellText(byKey["CUTTING::diff"], row), "")
	assert.equal(cellText(byKey["SEWING::planned"], row), "")
	assert.equal(cellText(byKey.qty, row), "32,469")
})

test("delays are highlighted: late actuals, negative diffs and overdue pending actions", () => {
	const byKey = Object.fromEntries(columns.map((column) => [column.key, column]))
	const today = "2026-11-30"
	const late = { steps: { CUTTING: { planned: "2026-07-03", rescheduled: "2026-07-03", actual: "2026-07-06", diff: -2 } } }
	const early = { steps: { CUTTING: { planned: "2026-07-03", rescheduled: "2026-07-03", actual: "2026-07-01", diff: 2 } } }
	const overdue = { steps: { CUTTING: { planned: "2026-07-03", rescheduled: "2026-11-20", actual: null, diff: 0 } } }
	assert.equal(cellTone(byKey["CUTTING::actual"], late, today), "late")
	assert.equal(cellTone(byKey["CUTTING::diff"], late, today), "late")
	assert.equal(cellText(byKey["CUTTING::diff"], late), "-2")
	assert.equal(cellTone(byKey["CUTTING::actual"], early, today), "done")
	assert.equal(cellTone(byKey["CUTTING::diff"], early, today), "early")
	assert.equal(cellText(byKey["CUTTING::diff"], early), "+2")
	assert.equal(cellTone(byKey["CUTTING::planned"], overdue, today), "overdue")
	assert.equal(cellTone(byKey["CUTTING::planned"], late, today), "")
	assert.equal(cellTone(byKey.delay, { delay: -4 }, today), "late")
})

test("hover card lists the action's dates as DD-MM-YYYY", () => {
	const row = { lot: "C0226-18", steps: { CUTTING: { lead_time: 10, planned: "2026-07-03", rescheduled: "2026-07-03", actual: "2026-07-06", diff: -2, reason: "Late fabric" } } }
	const card = stepCard(row, "CUTTING")
	assert.equal(card.title, "C0226-18 · CUTTING")
	assert.deepEqual(card.lines.map((line) => line.value), ["03-07-2026", "03-07-2026", "06-07-2026", "2 working days late", "10 days", "Late fabric"])
	assert.equal(stepCard({ steps: {} }, "CUTTING"), null)
})
