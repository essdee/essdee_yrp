import assert from "node:assert/strict"
import test from "node:test"

import { accessoryKey, accessoryTransferErrors, accessoryTransferPayload } from "../src/departments/finishing/finishingEntries.js"

const rows = [
	{ source_fp: "FP-1", lot: "LOT-1", warehouse: "WH-1", item: "Poly Bag", received_type: "Accepted", available_qty: 10 },
	{ source_fp: "FP-1", lot: "LOT-1", warehouse: "WH-1", item: "Outer Box", received_type: "Accepted", available_qty: 2 },
]

test("accessory payload sends only entered quantities", () => {
	const quantities = { [accessoryKey(rows[0])]: "4", [accessoryKey(rows[1])]: "" }
	assert.deepEqual(accessoryTransferPayload(rows, quantities), [
		{ source_fp: "FP-1", lot: "LOT-1", warehouse: "WH-1", item: "Poly Bag", received_type: "Accepted", qty: 4 },
	])
	assert.deepEqual(accessoryTransferErrors(rows, quantities), [])
})

test("accessory quantity above available is reported", () => {
	assert.deepEqual(accessoryTransferErrors(rows, { [accessoryKey(rows[1])]: 3 }), ["Transfer (3) exceeds available (2) for Outer Box in LOT-1"])
})
