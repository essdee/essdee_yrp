import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { lotPrintActions, lotPrintNote, lotPrintUrl } from "../src/departments/bulk-work-order/bulkWorkOrder.js"

const query = (url) => Object.fromEntries(new URL(url, "http://site").searchParams)
const draftRow = { name: "row-1", lot: "L-1", calc_input: "{}" }

test("Lot print actions follow the row state", () => {
	assert.deepEqual(lotPrintActions({ lot: "L-1" }), [])
	assert.deepEqual(lotPrintActions(draftRow).map((action) => [action.kind, action.label, action.disabled]), [["deliverables", "Print Deliverables", false], ["receivables", "Print Receivables", false]])
	assert.ok(lotPrintActions(draftRow, { dirty: true }).every((action) => action.disabled))
	assert.ok(lotPrintActions({ lot: "L-1", calc_input: "{}" }).every((action) => action.disabled))
	assert.ok(lotPrintActions({ name: "row-1", work_order: "WO-1" }, { dirty: true }).every((action) => !action.disabled))
	assert.match(lotPrintNote(draftRow), /Preview of this lot only/)
	assert.match(lotPrintNote(draftRow, { dirty: true }), /Save the Bulk Work Order/)
	assert.match(lotPrintNote({ work_order: "WO-1" }), /Work Order WO-1/)
})

test("Before submit a lot prints its own section of the bulk print", () => {
	assert.deepEqual(query(lotPrintUrl("YRP-BWO-1", draftRow, "deliverables")), { doctype: "SD YRP Bulk Work Order", name: "YRP-BWO-1", trigger_print: "0", format: "Essdee Bulk WO Deliverables", no_letterhead: "1", row: "row-1" })
	assert.equal(query(lotPrintUrl("YRP-BWO-1", draftRow, "receivables")).format, "Essdee Bulk WO Receivables")
})

test("After submit a lot prints its Work Order like the Work Order page", () => {
	const row = { ...draftRow, work_order: "YRP-WO-9" }
	assert.deepEqual(query(lotPrintUrl("YRP-BWO-1", row, "deliverables")), { doctype: "YRP Work Order", name: "YRP-WO-9", trigger_print: "1", format: "Essdee Work Order Deliverables", no_letterhead: "0" })
	assert.equal(query(lotPrintUrl("YRP-BWO-1", row, "receivables")).format, "Essdee Work Order Receivables")
})

test("Lot rows show the print menu with a hover card", () => {
	const source = readFileSync(new URL("../src/departments/bulk-work-order/BulkLotRow.vue", import.meta.url), "utf8")
	assert.match(source, /<HoverCard title="Print this lot"/)
	assert.match(source, /<Menu [^>]*ref="printMenu"[^>]*popup/)
	const editor = readFileSync(new URL("../src/departments/bulk-work-order/BulkWorkOrderEditorPage.vue", import.meta.url), "utf8")
	assert.match(editor, /@print="printLot\(row, \$event\)"/)
})
