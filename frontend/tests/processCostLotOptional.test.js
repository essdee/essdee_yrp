import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { mergeProcessCostRows, validateProcessCostRows } from "../src/departments/merch/process-cost/processCostViews.js"

const source = (path) => readFileSync(new URL(`../src/departments/${path}`, import.meta.url), "utf8")

test("Process Cost editor leaves Lot optional so the server decides", () => {
	const editor = source("merch/process-cost/ProcessCostEditor.vue")
	assert.match(editor, /const requiredFields = new Set\(\["process_name", "item", "uom", "supplier", "from_date", "tax_slab"\]\)/)
})

test("Bulk Create Process Cost keeps Lot prefilled and clearable only when the Process allows it", () => {
	const dialog = source("bulk-work-order/BulkProcessCostDialog.vue")
	assert.match(dialog, /<LinkField v-if="lotOptional" :model-value="lot" label="Lot"/)
	assert.match(dialog, /lot\.value = props\.row\.lot \|\| null/)
	assert.match(dialog, /process\?\.sd_yrp_lot_not_mandatory_for_process_cost/)
	assert.match(dialog, /lot: lot\.value \|\| null/)
})

test("Without a Lot, the Item's UOM fills the form and one flat price row is valid", () => {
	const editor = source("merch/process-cost/ProcessCostEditor.vue")
	assert.match(editor, /form\.uom = result\.uom/)
	assert.match(editor, /saveProcessCost\(form, /)
	const tiers = mergeProcessCostRows([], [], "")
	assert.deepEqual(tiers, [{ attribute_value: null, min_order_qty: 0, price: 0 }])
	tiers[0].price = 5
	assert.deepEqual(validateProcessCostRows(tiers, "", []), { cells: {}, message: "" })
})
