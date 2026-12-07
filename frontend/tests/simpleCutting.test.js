import assert from "node:assert/strict"
import test from "node:test"

import { canCancelEntry, defaultPanels, entryTotals, lotTransferPayload, lotTransferRows, newWorkOrderDefaults, toPieces } from "../src/departments/cutting/simple/simpleCutting.js"

const PANELS = [{ panel: "Front", quantity: 1, is_major: 1 }, { panel: "Back", quantity: 1, is_major: 0 }, { panel: "Sleeve", quantity: 2, is_major: 0 }]

test("Dozen quantities convert to pieces and drive the totals line", () => {
	assert.equal(toPieces(2, "Dozen"), 24)
	assert.equal(toPieces("5", "Dozen"), 60)
	assert.equal(toPieces(7, "Piece"), 7)
	assert.equal(toPieces("", "Dozen"), 0)
	const totals = entryTotals({ "55 cm": 0, "60 cm": 2, "65 cm": 5 }, "Dozen", PANELS, ["Back", "Sleeve"])
	assert.deepEqual(totals, { pieces: 84, bundles: 4, panelPieces: 252 })
})

test("every panel is ticked by default", () => {
	assert.deepEqual(defaultPanels(PANELS), ["Front", "Back", "Sleeve"])
	assert.deepEqual(defaultPanels([]), [])
	assert.deepEqual(defaultPanels(undefined), [])
})

test("Cancel shows only when the server allows it", () => {
	assert.equal(canCancelEntry({ can_cancel: true }), true)
	assert.equal(canCancelEntry({ can_cancel: false }), false)
	assert.equal(canCancelEntry({}), false)
	assert.equal(canCancelEntry(null), false)
})

test("Lot Transfer rows edit qty only and copy every other field from the server rows", () => {
	const serverRows = [
		{ item: "Cloth-White-26", warehouse: "Unit K", received_type: "Accepted", qty: 77.5, uom: "Kg" },
		{ item: "Cloth-White-22", warehouse: "Unit K", received_type: "Accepted", qty: 41.4, uom: "Kg" },
	]
	const rows = lotTransferRows(serverRows)
	assert.deepEqual(rows.map((row) => [row.balance, row.qty]), [[77.5, 77.5], [41.4, 41.4]])
	rows[0].qty = 5
	rows[0].item = "Tampered"
	rows[0].warehouse = "Elsewhere"
	rows[1].qty = 0
	assert.deepEqual(lotTransferPayload(rows, serverRows), [{ item: "Cloth-White-26", warehouse: "Unit K", received_type: "Accepted", qty: 5 }])
})

test("a new Work Order defaults the supplier only when the user has one unit", () => {
	assert.deepEqual(newWorkOrderDefaults([{ name: "Kunnathur", supplier_name: "Kunnathur" }]), { supplier: "Kunnathur" })
	assert.deepEqual(newWorkOrderDefaults([{ name: "A" }, { name: "B" }]), {})
	assert.deepEqual(newWorkOrderDefaults([]), {})
	assert.deepEqual(newWorkOrderDefaults(undefined), {})
})
