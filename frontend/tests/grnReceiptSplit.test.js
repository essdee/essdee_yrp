import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { canAddReceiptSplit, clearSavedRowIdentity } from "../src/departments/fabric-store/grnActualDia.js"

test("a receipt split drops the saved GRN row identity it was copied from", () => {
	const source = { dimensions: { received_type: "Accepted" }, values: { default: { qty: 8, ref_docname: "WOR-1", grn_item_name: "GRN-ROW-1", original_item_variant: "Fabric-24 Dia", is_saved_actual_dia: false, name: "GRN-ROW-1", row_index: 3 } } }
	const split = clearSavedRowIdentity(structuredClone(source))
	assert.deepEqual(split.values.default, { qty: 8, ref_docname: "WOR-1" })
	assert.equal(source.values.default.grn_item_name, "GRN-ROW-1")
})

test("Add split clears the copied row identity", () => {
	const source = readFileSync(new URL("../src/departments/fabric-store/GoodsReceivedNoteWorkspace.vue", import.meta.url), "utf8")
	assert.match(source, /const split = clearSavedRowIdentity\(clone\(row\)\)/)
})

test("Add split shows for Knitting and hides for later fabric processes", () => {
	assert.equal(canAddReceiptSplit({ is_dia_locked: false, actual_dia: { enabled: true } }), true)
	assert.equal(canAddReceiptSplit({ is_dia_locked: true }), false)
	assert.equal(canAddReceiptSplit({ is_dia_locked: false, special_source: { read_only: true } }), false)
	const source = readFileSync(new URL("../src/departments/fabric-store/GoodsReceivedNoteWorkspace.vue", import.meta.url), "utf8")
	assert.match(source, /const canAddSplit = computed\(\(\) => canEditDraft\.value && canAddReceiptSplit\(workspace\.value\)\)/)
})
