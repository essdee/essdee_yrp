import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

const read = (file) => readFileSync(new URL(`../src/departments/finishing/${file}`, import.meta.url), "utf8")
const desk = (file) => readFileSync(new URL(`../../essdee_yrp/public/js/Finishing/${file}`, import.meta.url), "utf8")

test("Create DC and Create GRN start with an empty Actual Date", () => {
	const dialog = read("FinishingEntryDialog.vue")
	assert.match(dialog, /actual_date: "",/)
	assert.doesNotMatch(dialog, /todayIso/)
	for (const file of ["FinishingQtyDetail.vue", "FinishingGRN.vue"]) {
		assert.match(desk(file), /"default": draft\?\.actual_date \|\| "",/)
		assert.doesNotMatch(desk(file), /get_today/)
	}
})

test("the dialog prefills from the plan's draft DC for its source entry and from the draft GRN", () => {
	const dialog = read("FinishingEntryDialog.vue")
	assert.match(dialog, /prefills\.value\?\.delivery_challans \|\| \[\]\)\.find\(\(row\) => row\.source_entry === \(props\.sourceEntry \|\| ""\)\)/)
	assert.match(dialog, /if \(props\.action === "create_grn"\) return prefills\.value\?\.grn/)
	assert.match(dialog, /getFinishingEntryPrefills\(props\.name\)/)
	assert.match(dialog, /entry\.value = prefilledEntry\(source\.value, draft\.value\.quantities\)/)
	assert.match(dialog, /<FinishingPackingEntry[^>]*:draft="draft"/)
})

test("the packing entry restores draft batches and size quantities", () => {
	const entry = read("components/FinishingPackingEntry.vue")
	assert.match(entry, /draftBatches\.forEach\(\(batch\) => addBatch\(batch\)\)/)
	assert.match(entry, /flat: sizeValues\(true\)/)
})
