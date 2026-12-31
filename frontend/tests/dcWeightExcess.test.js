import assert from "node:assert/strict"
import { existsSync, readFileSync } from "node:fs"
import test from "node:test"

import {
	compareDcCompletionGroups,
	evaluateDcReceiptRow,
	extractDcReceiptRows,
} from "../src/departments/fabric-store/dcWeightExcess.js"

const ROLL_RULE = { uoms: ["Roll"], mandatory: ["Roll"], default: null, primary: "Roll" }

function makeGroups(qty, rolls, rate = 1) {
	return [
		{
			primary_attribute_values: ["default"],
			items: [
				{
					name: "Fabric-22",
					item_variant: "Fabric-22-White",
					default_uom: "Kg",
					dimensions: { lot: "LOT-1", received_type: "Accepted" },
					secondary_uoms: ROLL_RULE,
					values: {
						default: {
							against_id_detail: "DCI-1",
							qty,
							rate,
							secondary_quantities: rolls > 0 ? [{ uom: "Roll", qty: rolls }] : [],
						},
					},
				},
			],
		},
	]
}

test("compareDcCompletionGroups supports partial transfers and blocks exceeding pending or all-zero", () => {
	const baselineRows = extractDcReceiptRows(makeGroups(10, 2, 1), { quantityKey: "qty" })
	assert.equal(baselineRows.length, 1)
	assert.equal(baselineRows[0].dc_qty, 10)
	assert.equal(baselineRows[0].dc_rate, 1)
	assert.equal(baselineRows[0].dc_amount, 10)
	assert.equal(baselineRows[0].dc_secondary_display, "2 Roll")

	// Partial transfer (6 of 10 Kg): allowed, leaves 4 Kg pending in Transit.
	const partial = compareDcCompletionGroups(baselineRows, makeGroups(6, 1, 1))
	assert.equal(evaluateDcReceiptRow(partial.rows[0]).remainingQty, 4)
	assert.equal(partial.summary.hasPartial, true)
	assert.equal(partial.summary.totalReceivingQty, 6)
	assert.equal(partial.summary.totalRemainingQty, 4)
	assert.equal(partial.summary.canSubmit, true)

	// Full transfer (10 of 10 Kg): allowed, nothing left pending.
	const full = compareDcCompletionGroups(baselineRows, makeGroups(10, 2, 1))
	assert.equal(full.summary.hasPartial, false)
	assert.equal(full.summary.totalReceivingQty, 10)
	assert.equal(full.summary.totalRemainingQty, 0)
	assert.equal(full.summary.canSubmit, true)

	// Exceeds pending (11 > 10 Kg): blocked.
	const excess = compareDcCompletionGroups(baselineRows, makeGroups(11, 2, 1))
	assert.equal(excess.summary.hasExceedsPending, true)
	assert.equal(excess.summary.canSubmit, false)
	assert.match(excess.summary.exceedsPendingNotes[0], /11 exceeds pending 10/)

	// All-zero qty: blocked.
	const zeroQty = compareDcCompletionGroups(baselineRows, makeGroups(0, 0, 1))
	assert.equal(zeroQty.summary.allZero, true)
	assert.equal(zeroQty.summary.canSubmit, false)
})

test("DC/GRN Completion supports inline partial transfer without extra popup", () => {
	assert.equal(
		existsSync(new URL("../src/departments/fabric-store/DcActualReceiptDialog.vue", import.meta.url)),
		false,
	)

	const composer = readFileSync(new URL("../src/components/stock/StockItemComposer.vue", import.meta.url), "utf8")
	assert.match(composer, /v-if="inlineEditable"/)
	assert.match(composer, /isCompletionPurpose = computed\(\(\) => \["DC Completion", "GRN Completion"\]\.includes\(props\.purpose\)\)/)
	assert.match(composer, /v-if="inlineEditable && rowOffersSecondary\(row\)"/)

	const dialog = readFileSync(new URL("../src/departments/fabric-store/FabricStockOperationDialog.vue", import.meta.url), "utf8")
	assert.match(dialog, /:inline-editable="operation === 'stock_entry' && \(!editor\.protected_completion \|\| isCompletionEntry\)"/)
	assert.match(dialog, /isGrnCompletion/)
	assert.match(dialog, /compareDcCompletionGroups/)
	assert.match(dialog, /hasExceedsPending/)
	assert.match(dialog, /Partial transfer:/)
	assert.doesNotMatch(dialog, /syncDcCompletionRates/)
	assert.doesNotMatch(dialog, /DcActualReceiptDialog/)
	assert.doesNotMatch(dialog, /postDcWeightExcess/)

	for (const rel of [
		"../src/departments/fabric-store/DeliveryChallanWorkspace.vue",
		"../src/departments/cutting/simple/SimpleDeliveryChallanWorkspace.vue",
	]) {
		const source = readFileSync(new URL(rel, import.meta.url), "utf8")
		assert.doesNotMatch(source, /DcActualReceiptDialog/, rel)
		assert.doesNotMatch(source, /postDcWeightExcess/, rel)
	}
})
