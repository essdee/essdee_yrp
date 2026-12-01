import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import {
	ALLOCATION_COLUMNS, mrpTone, moveRow, rowCard, rowPayload, slipText, slipTone, statusTone, unitTotals, visibleRows, workOrderUnitWarning,
} from "../src/departments/planning/time-and-action/finishing-allocation/finishingAllocation.js"

const rows = [
	{ name: "a", lot: "L1", target: 12000, planned_qty: 24000, is_done: true, end_date: "2026-10-01", status: "Done" },
	{ name: "b", lot: "L2", target: 12000, planned_qty: 6000, end_date: "2026-12-01", status: "Ready to Pack" },
	{ name: "c", lot: "L3", target: 6000, quantity: 3000, planned_qty: 3000, end_date: "2026-12-03", status: "No Work Order · CUTTING" },
]

test("columns follow the sheet: style, lot, MRP, accessory, work order, qty, remarks, target, duration, dates, freeze, status", () => {
	const keys = ALLOCATION_COLUMNS.map((column) => column.key)
	assert.deepEqual(keys, [
		"handle", "idx", "style", "lot", "mrp_status", "accessory_details", "work_order", "planned_qty", "quantity", "remarks",
		"target", "duration", "start_date", "end_date", "revised_dispatch_date", "frozen_dispatch_date", "status",
	])
	assert.deepEqual(ALLOCATION_COLUMNS.filter((column) => column.editable).map((column) => column.key), ["accessory_details", "quantity", "remarks", "target"])
})

test("done rows are hidden unless asked for", () => {
	assert.deepEqual(visibleRows(rows, false).map((row) => row.name), ["b", "c"])
	assert.equal(visibleRows(rows, true).length, 3)
})

test("dragging a row before another reorders the full list, hidden rows included", () => {
	assert.deepEqual(moveRow(rows, "c", "b").map((row) => row.name), ["a", "c", "b"])
	assert.deepEqual(moveRow(rows, "b", null).map((row) => row.name), ["a", "c", "b"])
	assert.deepEqual(moveRow(rows, "b", "b").map((row) => row.name), ["a", "b", "c"])
})

test("payload sends only the editable fields in order", () => {
	assert.deepEqual(rowPayload(rows.slice(1, 3)), [
		{ name: "b", lot: "L2", quantity: null, target: 12000, accessory_details: "", remarks: "" },
		{ name: "c", lot: "L3", quantity: 3000, target: 6000, accessory_details: "", remarks: "" },
	])
})

test("totals count open rows and the last end date", () => {
	assert.deepEqual(unitTotals(rows), { open: 2, done: 1, pieces: 9000, lastEnd: "03-12-2026" })
})

test("chip tones", () => {
	assert.equal(mrpTone("Updated"), "success")
	assert.equal(mrpTone("Not updated"), "danger")
	assert.equal(mrpTone("No PPO"), "muted")
	assert.equal(statusTone(rows[0]), "success")
	assert.equal(statusTone(rows[1]), "info")
	assert.equal(statusTone(rows[2]), "warning")
})

test("slip shows signed working days against the frozen date", () => {
	assert.equal(slipText(2), "+2")
	assert.equal(slipText(-1), "−1")
	assert.equal(slipText(0), "0")
	assert.equal(slipText(null), "")
	assert.equal(slipTone(2), "danger")
	assert.equal(slipTone(-1), "success")
	assert.equal(slipTone(0), "")
})

test("warns when the packing Work Order is at another unit", () => {
	assert.equal(workOrderUnitWarning({ work_order_unit: "S-1", work_order_unit_name: "Other" }, "S-2"), "WO at Other")
	assert.equal(workOrderUnitWarning({ work_order_unit: "S-2" }, "S-2"), "")
	assert.equal(workOrderUnitWarning({}, "S-2"), "")
})

test("hover card lists dates as DD-MM-YYYY", () => {
	const card = rowCard({ ...rows[1], start_date: "2026-11-28", revised_dispatch_date: "2026-12-02", frozen_dispatch_date: "2026-11-30", slip: 2, work_order: "WO-1", duration: 0.5 })
	assert.equal(card.title, "L2")
	const lines = Object.fromEntries(card.lines.map((line) => [line.label, line.value]))
	assert.equal(lines.Start, "28-11-2026")
	assert.equal(lines["Frozen dispatch"], "30-11-2026 (+2 working days)")
	assert.equal(Object.fromEntries(rowCard({ ...rows[1], frozen_dispatch_date: "2026-11-30", slip: -1 }).lines.map((line) => [line.label, line.value]))["Frozen dispatch"], "30-11-2026 (−1 working day)")
	assert.equal(lines.Duration, "0.50 days")
})

test("the finishing grid freezes chosen columns first, keeps the drag handle out of the column chooser", async () => {
	const { arrangedAllocationColumns, CHOOSABLE_COLUMNS, FINISHING_LAYOUT_KEY } = await import("../src/departments/planning/time-and-action/finishing-allocation/finishingAllocation.js")
	const { emptySheetLayout, setFrozen } = await import("../src/departments/planning/time-and-action/sheet/sheetLayout.js")
	assert.equal(FINISHING_LAYOUT_KEY, "WebFinishingAllocation")
	assert.ok(!CHOOSABLE_COLUMNS.some((column) => column.key === "handle"))
	const arranged = arrangedAllocationColumns(setFrozen(setFrozen(emptySheetLayout(), "lot", true), "style", true))
	assert.deepEqual(arranged.slice(0, 3).map((column) => [column.key, column.frozen]), [["handle", true], ["style", true], ["lot", true]])
	assert.equal(arranged[2].lastFrozen, true)
	assert.equal(arranged[3].frozen, false)
	assert.deepEqual(arrangedAllocationColumns(emptySheetLayout()).map((column) => column.key), ALLOCATION_COLUMNS.map((column) => column.key))
})

test("Finishing Allocation widths come from the saved layout, frozen offsets follow them, and the header word floor holds", async () => {
	const { arrangedAllocationColumns } = await import("../src/departments/planning/time-and-action/finishing-allocation/finishingAllocation.js")
	const { emptySheetLayout, frozenOffsets, headerMinWidth, setFrozen, setWidth } = await import("../src/departments/planning/time-and-action/sheet/sheetLayout.js")
	const layout = setWidth(setWidth(setFrozen(emptySheetLayout(), "style", true), "style", 220), "frozen_dispatch_date", 10)
	const arranged = arrangedAllocationColumns(layout)
	const byKey = Object.fromEntries(arranged.map((column) => [column.key, column]))
	assert.equal(byKey.style.width, 220)
	assert.equal(byKey.frozen_dispatch_date.width, headerMinWidth({ label: "Frozen Dispatch" }))
	assert.deepEqual(frozenOffsets(arranged), { handle: 0, style: 30 })
})

test("the intro helper text is gone from the Finishing Allocation tab", () => {
	const source = readFileSync(new URL("../src/departments/planning/time-and-action/finishing-allocation/FinishingAllocationTab.vue", import.meta.url), "utf8")
	assert.ok(!source.includes("Lots per finishing unit in priority order"))
})

test("only the first open row's Start is typed; a new unit has no start date field", async () => {
	const { startDateRow, isFinishingCompleted } = await import("../src/departments/planning/time-and-action/finishing-allocation/finishingAllocation.js")
	assert.equal(startDateRow(rows).name, "b")
	assert.equal(startDateRow([]), null)
	assert.equal(isFinishingCompleted({ is_done: true }), true)
	assert.equal(isFinishingCompleted({ is_completed: true }), true)
	assert.equal(isFinishingCompleted({}), false)
	const tab = readFileSync(new URL("../src/departments/planning/time-and-action/finishing-allocation/FinishingAllocationTab.vue", import.meta.url), "utf8")
	const table = readFileSync(new URL("../src/departments/planning/time-and-action/finishing-allocation/UnitAllocationTable.vue", import.meta.url), "utf8")
	assert.ok(!tab.includes("First start date") && !table.includes("First start date"))
})
