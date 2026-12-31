import assert from "node:assert/strict"
import test from "node:test"

import {
	addSortLevel, applyView, columnValues, completedCount, emptyView, filterCount, hideCompleted, isFilterActive, keepOrder, parseView, removeSort, setFilter, setSort, sortLevel,
} from "../src/departments/planning/time-and-action/sheet/sheetFilters.js"
import { finishingAccessor } from "../src/departments/planning/time-and-action/finishing-allocation/finishingAllocation.js"
import { cellText, getSheetColumns, sheetAccessor } from "../src/departments/planning/time-and-action/sheet/sheetColumns.js"
import { emptySheetLayout, hasSavedSheetState, isLayoutCustomized, parseSheetLayout, resetColumns } from "../src/departments/planning/time-and-action/sheet/sheetLayout.js"

const columns = [
	{ key: "lot", type: "text" },
	{ key: "cutting_type", type: "text" },
	{ key: "priority", type: "number" },
	{ key: "date", type: "date" },
]
const rows = [
	{ name: "A", lot: "L1", cutting_type: "Machine", priority: 3, date: "2026-03-10" },
	{ name: "B", lot: "L2", cutting_type: "Manual", priority: 1, date: "2026-01-05" },
	{ name: "C", lot: "L3", cutting_type: "Machine", priority: null, date: null },
	{ name: "D", lot: "L4", cutting_type: null, priority: 10, date: "2026-12-01" },
	{ name: "E", lot: "L5", cutting_type: "Machine", priority: 2, date: "2026-02-20" },
]
const names = (list) => list.map((row) => row.name)
const view = (patch) => ({ ...emptyView(), ...patch })

test("a value filter keeps only the ticked values, blanks included as an empty string", () => {
	assert.deepEqual(names(applyView(columns, rows, view({ filters: { cutting_type: { values: ["Machine"] } } }))), ["A", "C", "E"])
	assert.deepEqual(names(applyView(columns, rows, view({ filters: { cutting_type: { values: [""] } } }))), ["D"])
})

test("filters on several columns combine with AND", () => {
	const filters = { cutting_type: { values: ["Machine"] }, priority: { min: 2, max: null } }
	assert.deepEqual(names(applyView(columns, rows, view({ filters }))), ["A", "E"])
})

test("a number range is inclusive and drops blanks", () => {
	assert.deepEqual(names(applyView(columns, rows, view({ filters: { priority: { min: 1, max: 3 } } }))), ["A", "B", "E"])
})

test("a date range compares chronologically and drops blanks", () => {
	const filters = { date: { from: "2026-02-01", to: "2026-03-31" } }
	assert.deepEqual(names(applyView(columns, rows, view({ filters }))), ["A", "E"])
})

test("numbers sort numerically, not as text, with blanks last in both directions", () => {
	assert.deepEqual(names(applyView(columns, rows, view({ sorts: [{ key: "priority", direction: "asc" }] }))), ["B", "E", "A", "D", "C"])
	assert.deepEqual(names(applyView(columns, rows, view({ sorts: [{ key: "priority", direction: "desc" }] }))), ["D", "A", "E", "B", "C"])
})

test("blank-like numbers (\"\", spaces, undefined) sort last in both directions", () => {
	const blanks = [{ name: "P", priority: "" }, { name: "Q", priority: 2 }, { name: "R", priority: "  " }, { name: "S" }, { name: "T", priority: "1" }]
	assert.deepEqual(names(applyView(columns, blanks, view({ sorts: [{ key: "priority", direction: "asc" }] }))), ["T", "Q", "P", "R", "S"])
	assert.deepEqual(names(applyView(columns, blanks, view({ sorts: [{ key: "priority", direction: "desc" }] }))), ["Q", "T", "P", "R", "S"])
})

test("sheet Cutting Priority: a stored 0 is blank and sorts last in both directions", () => {
	const priority = getSheetColumns([]).find((column) => column.key === "cutting_priority")
	const sheetRows = [{ name: "A", cutting_priority: 0 }, { name: "B", cutting_priority: 10 }, { name: "C", cutting_priority: null }, { name: "D", cutting_priority: 9 }]
	const sort = (direction) => names(applyView([priority], sheetRows, view({ sorts: [{ key: "cutting_priority", direction }] }), sheetAccessor))
	assert.deepEqual(sort("asc"), ["D", "B", "A", "C"])
	assert.deepEqual(sort("desc"), ["B", "D", "A", "C"])
	assert.equal(cellText(priority, sheetRows[0]), "")
})

test("dates sort chronologically with blanks last", () => {
	assert.deepEqual(names(applyView(columns, rows, view({ sorts: [{ key: "date", direction: "asc" }] }))), ["B", "E", "A", "D", "C"])
})

test("a second sort level breaks ties of the first", () => {
	const sorts = [{ key: "cutting_type", direction: "asc" }, { key: "priority", direction: "asc" }]
	assert.deepEqual(names(applyView(columns, rows, view({ sorts }))), ["E", "A", "C", "B", "D"])
})

test("filter then sort: Machine rows by priority", () => {
	const result = applyView(columns, rows, view({ filters: { cutting_type: { values: ["Machine"] } }, sorts: [{ key: "priority", direction: "asc" }] }))
	assert.deepEqual(names(result), ["E", "A", "C"])
})

test("filters and sorts on columns that no longer exist are ignored", () => {
	const result = applyView(columns, rows, view({ filters: { gone: { values: ["x"] } }, sorts: [{ key: "gone", direction: "asc" }] }))
	assert.deepEqual(names(result), names(rows))
})

test("applyView does not reorder the input rows", () => {
	const input = [...rows]
	applyView(columns, input, view({ sorts: [{ key: "priority", direction: "asc" }] }))
	assert.deepEqual(names(input), names(rows))
})

test("columnValues lists distinct texts sorted with blanks last", () => {
	assert.deepEqual(columnValues(columns[1], rows), ["Machine", "Manual", ""])
})

test("setSort replaces every level, addSortLevel appends or flips a level, removeSort drops it", () => {
	let sorts = setSort([{ key: "lot", direction: "asc" }], "cutting_type", "asc")
	assert.deepEqual(sorts, [{ key: "cutting_type", direction: "asc" }])
	sorts = addSortLevel(sorts, "priority", "asc")
	assert.deepEqual(sorts.map((level) => level.key), ["cutting_type", "priority"])
	sorts = addSortLevel(sorts, "cutting_type", "desc")
	assert.deepEqual(sorts, [{ key: "cutting_type", direction: "desc" }, { key: "priority", direction: "asc" }])
	assert.deepEqual(sortLevel(sorts, "priority"), { index: 2, direction: "asc" })
	assert.equal(sortLevel(sorts, "lot"), null)
	assert.deepEqual(removeSort(sorts, "cutting_type"), [{ key: "priority", direction: "asc" }])
})

test("setFilter drops an empty filter, filterCount counts active ones", () => {
	let filters = setFilter({}, "cutting_type", { values: ["Machine"] })
	filters = setFilter(filters, "priority", { min: null, max: null })
	assert.deepEqual(Object.keys(filters), ["cutting_type"])
	assert.equal(filterCount(filters), 1)
	assert.equal(isFilterActive(filters, "cutting_type"), true)
	assert.deepEqual(setFilter(filters, "cutting_type", null), {})
})

test("parseView keeps only well-formed filters and sorts", () => {
	const parsed = parseView({
		filters: { a: { values: ["x", 1] }, b: { min: 1, max: "bad" }, c: { from: "2026-01-01", to: "" }, d: "junk", e: { values: [] } },
		sorts: [{ key: "a", direction: "desc" }, { key: "b", direction: "sideways" }, "junk"],
	})
	assert.deepEqual(parsed.filters, { a: { values: ["x", "1"] }, b: { min: 1, max: null }, c: { from: "2026-01-01", to: null } })
	assert.deepEqual(parsed.sorts, [{ key: "a", direction: "desc" }, { key: "b", direction: "asc" }])
	assert.deepEqual(parseView(null), emptyView())
})

test("the saved sheet layout carries filters and sorts; column reset is separate from them", () => {
	const layout = parseSheetLayout({ filters: { cutting_type: { values: ["Machine"] } }, sorts: [{ key: "cutting_priority", direction: "asc" }] })
	assert.deepEqual(layout.filters, { cutting_type: { values: ["Machine"] } })
	assert.deepEqual(layout.sorts, [{ key: "cutting_priority", direction: "asc" }])
	assert.equal(isLayoutCustomized(layout), false)
	assert.equal(hasSavedSheetState(layout), true)
	assert.equal(hasSavedSheetState(emptySheetLayout()), false)
})

test("sheet accessor types columns by kind and reads step values", () => {
	const step = { key: "CUTTING::planned", group: "CUTTING", field: "planned", kind: "step-date" }
	const diff = { key: "CUTTING::diff", group: "CUTTING", field: "diff", kind: "step-diff" }
	assert.equal(sheetAccessor.type(step), "date")
	assert.equal(sheetAccessor.type(diff), "number")
	assert.equal(sheetAccessor.type({ key: "cutting_priority", kind: "number" }), "number")
	assert.equal(sheetAccessor.type({ key: "delay", kind: "running" }), "number")
	assert.equal(sheetAccessor.type({ key: "item" }), "text")
	const row = { steps: { CUTTING: { planned: "2026-01-02", actual: null, diff: 0 } } }
	assert.equal(sheetAccessor.value(step, row), "2026-01-02")
	assert.equal(sheetAccessor.value(diff, row), null)
})

test("keepOrder swaps in fresh row objects in the shown order, drops gone rows and places new ones after the row they follow", () => {
	const shown = [{ name: "B" }, { name: "A" }, { name: "C" }]
	const fresh = [{ name: "A", v: 1 }, { name: "B", v: 2 }, { name: "D", v: 4 }]
	const result = keepOrder(shown, fresh)
	assert.deepEqual(result, [{ name: "B", v: 2 }, { name: "D", v: 4 }, { name: "A", v: 1 }])
	assert.deepEqual(keepOrder([{ name: "A" }, { name: "C" }], [{ name: "A" }, { name: "BAL" }, { name: "C" }]).map((row) => row.name), ["A", "BAL", "C"])
	assert.deepEqual(keepOrder([{ name: "A" }], [{ name: "N1" }, { name: "N2" }, { name: "A" }]).map((row) => row.name), ["N1", "N2", "A"])
})

test("finishing accessor types numeric and date columns and shows dates DD-MM-YYYY", () => {
	assert.equal(finishingAccessor.type({ key: "target", numeric: true }), "number")
	assert.equal(finishingAccessor.type({ key: "quantity", type: "number" }), "number")
	assert.equal(finishingAccessor.type({ key: "end_date", date: true }), "date")
	assert.equal(finishingAccessor.type({ key: "style" }), "text")
	assert.equal(finishingAccessor.text({ key: "end_date", date: true }, { end_date: "2026-12-01" }), "01-12-2026")
	assert.equal(finishingAccessor.text({ key: "style" }, { style: null }), "")
})

test("completed rows are hidden unless shown, and counted", () => {
	const list = [{ name: "A", is_completed: true }, { name: "B" }, { name: "C", is_done: true }]
	assert.deepEqual(names(hideCompleted(list, false)), ["B", "C"])
	assert.deepEqual(names(hideCompleted(list, true)), ["A", "B", "C"])
	assert.equal(completedCount(list), 1)
	const finishing = (row) => Boolean(row.is_completed || row.is_done)
	assert.deepEqual(names(hideCompleted(list, false, finishing)), ["B"])
	assert.equal(completedCount(list, finishing), 2)
})

test("the saved layout remembers Show completed and a column reset keeps it", () => {
	const layout = parseSheetLayout({ showCompleted: true })
	assert.equal(layout.showCompleted, true)
	assert.equal(parseSheetLayout({ showCompleted: "yes" }).showCompleted, false)
	assert.equal(hasSavedSheetState(layout), true)
	assert.equal(resetColumns({ ...layout, order: ["lot"] }).showCompleted, true)
})
