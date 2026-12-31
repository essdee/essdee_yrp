import assert from "node:assert/strict"
import fs from "node:fs"
import path from "node:path"
import test from "node:test"

import { reworkMax, reworkOverPendingError, reworkRowsError } from "../src/departments/finishing/reports/reworkRules.js"

const entrySource = fs.readFileSync(path.resolve(import.meta.dirname, "../src/departments/finishing/components/FinishingReworkEntry.vue"), "utf8")
const detailsSource = fs.readFileSync(path.resolve(import.meta.dirname, "../src/departments/finishing/FinishingReworkDetails.vue"), "utf8")

const row = (values) => ({ size: "M", rework_qty: 4, rejected: 0, saved_rejected: 0, rework: 0, ...values })

test("Reworked plus the saved Rejection cannot exceed pending", () => {
	const item = row({ rejected: 4, saved_rejected: 4, rework: 1 })
	const message = "Reworked (1) + Rejection (4) for M cannot exceed pending 4. Lower the Rejection and click Update Rejection Qty first."
	assert.equal(reworkOverPendingError(item, "size"), message)
	assert.equal(reworkRowsError([item], true, "size"), message)
})

test("a Rejection lowered but not yet saved still blocks Reworked", () => {
	assert.match(reworkRowsError([row({ rejected: 0, saved_rejected: 4, rework: 1 })], true, "size"), /Update Rejection Qty first/)
})

test("Reworked within pending minus the saved Rejection is allowed", () => {
	assert.equal(reworkRowsError([row({ rejected: 1, saved_rejected: 1, rework: 3 })], true, "size"), "")
	assert.equal(reworkRowsError([row({ rework: 4 })], true, "size"), "")
})

test("Rejection and Complete actions keep their own checks", () => {
	assert.equal(reworkRowsError([row({ rejected: 4, saved_rejected: 4, rework: 1 })]), "")
	assert.equal(reworkRowsError([row({ rejected: 5 })]), "Rejected quantity must be between 0 and the pending quantity.")
})

test("Reworked input max is pending minus the saved Rejection", () => {
	assert.equal(reworkMax(row({ saved_rejected: 3 })), 1)
	assert.equal(reworkMax(row({ saved_rejected: 6 })), 0)
	assert.match(entrySource, /v-model="item\.rework"[^>]*:max="reworkMax\(item\)"/)
})

test("the entry warns inline and disables Update Reworked Piece while over pending", () => {
	assert.match(entrySource, /<Message v-for="\(message, index\) in editable \? overPendingErrors : \[\]"[^>]*severity="warn"/)
	assert.match(entrySource, /label="Update Reworked Piece"[^>]*:disabled="busy \|\| overPendingErrors\.length > 0"/)
	assert.match(detailsSource, /reworkRowsError\(group\.items, true, size\)/)
})

test("Show Reworked explains why completed rows are read-only", () => {
	assert.match(detailsSource, /<p v-if="appliedShowReworked" class="finishing-empty">Completed reworks are read-only\. Untick Show Reworked to enter pending reworks\.<\/p>/)
})
