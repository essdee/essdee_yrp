import assert from "node:assert/strict"
import test from "node:test"

import { assignmentActions, cellSummary, isCellAvailable, isClosable, lotRowsFromPicks, missingRates, picksFromLots, ratesFromLots, setCellQuantity, rowsForTab, selectionTotals, tabCounts, toggleCells, WO_ASSIGNMENT_ROUTES } from "../src/departments/merch-pd/wo-assignment/woAssignmentViews.js"

const cell = (row, col, remaining, extra = {}) => ({ key: `${row}|${col}`, row, col, colour: row, dia: col, remaining, program: remaining || 10, taken: false, ...extra })
const fabric = { item: "30's OE Cloth", production_detail: "OE-2", cols: ["20 Dia", "24 Dia"], rows: ["Navy", "Black"], uom: "Kg",
	cells: [cell("Navy", "20 Dia", 50), cell("Navy", "24 Dia", 30), cell("Black", "20 Dia", 0, { taken: true, taken_kind: "WO" }), cell("Black", "24 Dia", 20, { taken: true, taken_kind: "Assigned" })] }
const rows = [
	{ name: "A3", status: "Draft", docstatus: 0, lines: [{ lot: "L1", line_status: "Open" }] },
	{ name: "A2", status: "Open", docstatus: 1, lines: [{ lot: "L1", line_status: "Open" }, { lot: "L2", line_status: "WO Created" }] },
	{ name: "A1", status: "Closed", docstatus: 1, lines: [{ lot: "L3", line_status: "Closed" }] },
]

test("only cells with a balance that nothing holds can be ticked", () => {
	assert.deepEqual(fabric.cells.map(isCellAvailable), [true, true, false, false])
})

test("a row, column or All toggle ticks every free cell at its remaining, and unticks when all are on", () => {
	const once = toggleCells(new Map(), fabric.cells)
	assert.deepEqual([...once], [["Navy|20 Dia", 50], ["Navy|24 Dia", 30]])
	assert.deepEqual([...toggleCells(once, fabric.cells)], [])
	assert.deepEqual([...toggleCells(new Map([["Navy|20 Dia", 50]]), fabric.cells.filter((item) => item.col === "20 Dia"))], [])
	assert.deepEqual([...toggleCells(new Map([["Navy|20 Dia", 12]]), fabric.cells)], [["Navy|20 Dia", 12], ["Navy|24 Dia", 30]], "a typed quantity survives a row toggle")
})

test("typing a quantity ticks the cell, above the remaining too; clearing or 0 unticks it", () => {
	const [navy20] = fabric.cells
	assert.deepEqual([...setCellQuantity(new Map(), navy20, "10")], [["Navy|20 Dia", 10]])
	assert.deepEqual([...setCellQuantity(new Map(), navy20, 75)], [["Navy|20 Dia", 75]])
	assert.deepEqual([...setCellQuantity(new Map([["Navy|20 Dia", 10]]), navy20, "")], [])
	assert.deepEqual([...setCellQuantity(new Map([["Navy|20 Dia", 10]]), navy20, 0)], [])
})

test("selection totals add the typed quantities over every cloth tab", () => {
	const picks = { [fabric.item]: new Map([["Navy|20 Dia", 10], ["Navy|24 Dia", 30]]) }
	assert.deepEqual(selectionTotals([fabric], picks), { count: 2, quantity: 40 })
})

test("ticks become one lot row per cloth with typed quantities and rate, and come back for Edit", () => {
	const picks = { [fabric.item]: new Map([["Navy|24 Dia", 18]]), Other: new Map() }
	const lots = lotRowsFromPicks("GY1", [fabric, { item: "Other", production_detail: "O-1", cells: [] }], picks, { [fabric.item]: 6.5 })
	assert.deepEqual(lots.map((row) => [row.lot, row.item, row.production_detail, row.rate, row.cells.map((item) => [item.dia, item.quantity])]), [["GY1", "30's OE Cloth", "OE-2", 6.5, [["24 Dia", 18]]]])
	assert.equal(lots[0].quantity, 18)
	assert.deepEqual(Object.fromEntries(Object.entries(picksFromLots(lots, "GY1")).map(([key, value]) => [key, [...value]])), { [fabric.item]: [["Navy|24 Dia", 18]] })
	assert.deepEqual(ratesFromLots(lots, "GY1", [fabric, { item: "Other", rate: 4 }]), { [fabric.item]: 6.5, Other: 4 })
})

test("the lot summary lists each colour's dias, or All dias when every dia with a program is chosen", () => {
	const cells = [{ colour: "Navy", dia: "20 Dia", quantity: 50 }, { colour: "Navy", dia: "24 Dia", quantity: 30 }, { colour: "Black", dia: "24 Dia", quantity: 20 }]
	assert.deepEqual(cellSummary(cells, fabric), [{ row: "Navy", text: "All dias", quantity: 80 }, { row: "Black", text: "24 Dia", quantity: 20 }])
	assert.deepEqual(cellSummary(cells.slice(0, 1)), [{ row: "Navy", text: "20 Dia", quantity: 50 }])
	assert.deepEqual(cellSummary([{ colour: "Red", size: "80 cm", quantity: 5 }]), [{ row: "Red", text: "80 cm", quantity: 5 }])
})

test("tracker tabs: Pending is everything not Closed or Cancelled", () => {
	assert.deepEqual(rowsForTab(rows, "Pending").map((row) => row.name), ["A3", "A2"])
	assert.deepEqual(rowsForTab(rows, "WO Created").map((row) => row.name), [])
	assert.deepEqual(rowsForTab(rows, "Closed").map((row) => row.name), ["A1"])
	assert.deepEqual(tabCounts(rows), { Pending: 2, Open: 1, "WO Created": 0, Closed: 1, Cancelled: 0, All: 3 })
})

test("cancelled assignments have their own tab, so All = Pending + Closed + Cancelled; summary dias are in number order", () => {
	const withCancelled = [...rows, { name: "A0", status: "Cancelled", docstatus: 2, lines: [{ lot: "L9", line_status: "Open" }] }]
	assert.deepEqual(rowsForTab(withCancelled, "Pending").map((row) => row.name), ["A3", "A2"])
	assert.deepEqual(rowsForTab(withCancelled, "All").map((row) => row.name), ["A3", "A2", "A1", "A0"])
	assert.deepEqual(rowsForTab(withCancelled, "Cancelled").map((row) => row.name), ["A0"])
	const counts = tabCounts(withCancelled)
	assert.deepEqual(counts, { Pending: 2, Open: 1, "WO Created": 0, Closed: 1, Cancelled: 1, All: 4 })
	assert.equal(counts.Pending + counts.Closed + counts.Cancelled, counts.All)
	assert.deepEqual(cellSummary([{ colour: "Navy", dia: "32 Dia", quantity: 1 }, { colour: "Navy", dia: "20 Dia", quantity: 1 }, { colour: "Navy", dia: "26 Dia", quantity: 1 }])[0].text, "20 Dia, 26 Dia, 32 Dia")
})

test("actions: draft saves and submits; submitted offers Create WO for one Open lot, Bulk for several, Close for managers, Cancel while all Open", () => {
	const noop = () => {}
	const state = { busy: false, dirty: true, save: noop, saveSubmit: noop, remove: noop, cancel: noop, createWorkOrder: noop, createBulk: noop, close: noop }
	const all = { can_write: true, can_create: true, can_submit: true, can_delete: true, can_cancel: true }
	const keys = (workspace) => assignmentActions(workspace, state).map((action) => action.key)
	assert.deepEqual(keys({ record: { docstatus: 0 }, permissions: all, lots: [] }), ["save", "submit"])
	assert.deepEqual(keys({ record: { name: "A", docstatus: 0 }, permissions: all, lots: [] }), ["save", "submit", "delete"])
	const open = (line_status) => ({ line_status })
	assert.deepEqual(keys({ record: { name: "A", docstatus: 1 }, permissions: all, can_close: true, lots: [open("Open")] }), ["work-order", "close", "cancel"])
	assert.deepEqual(keys({ record: { name: "A", docstatus: 1 }, permissions: all, can_close: false, lots: [open("Open"), open("Open"), open("WO Created")] }), ["bulk"])
	assert.deepEqual(keys({ record: { name: "A", docstatus: 1 }, permissions: all, can_close: true, lots: [open("Closed")] }), [])
	assert.equal(isClosable({ line_status: "Closed" }), true, "a line closed by its Work Order can still be released")
	assert.equal(isClosable({ line_status: "Closed", close_reason: "Done" }), false)
	assert.deepEqual(keys({ record: { name: "A", docstatus: 2 }, permissions: all, can_close: true, lots: [open("Open")] }), [])
})

test("routes live under Merch PD so a Merch PD layout lock keeps Work Orders reachable", () => {
	assert.equal(WO_ASSIGNMENT_ROUTES.listPath, "/merch-pd/work-order-assignments")
	assert.equal(WO_ASSIGNMENT_ROUTES.workOrderPath("WO-1"), "/merch-pd/work-order-assignments/work-orders/WO-1")
	assert.equal(WO_ASSIGNMENT_ROUTES.bulkWorkOrderPath("BWO 1"), "/merch-pd/work-order-assignments/bulk-work-orders/BWO%201")
})

test("every cloth with ticked cells needs a rate above 0 before Assign; a prefilled rate counts", () => {
	const other = { item: "Other", production_detail: "O-1", cells: [] }
	const picks = { [fabric.item]: new Map([["Navy|20 Dia", 10]]), Other: new Map() }
	assert.deepEqual(missingRates([fabric, other], picks, {}), [fabric.item])
	assert.deepEqual(missingRates([fabric, other], picks, { [fabric.item]: 0 }), [fabric.item])
	assert.deepEqual(missingRates([fabric, other], picks, { [fabric.item]: 5 }), [])
	assert.deepEqual(missingRates([fabric, other], { [fabric.item]: new Map() }, {}), [], "a cloth with no ticks needs no rate")
})
