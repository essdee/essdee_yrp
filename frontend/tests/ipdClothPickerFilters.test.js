import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { CLOTH_COLUMNS } from "../src/departments/merch/ipd/sections/clothRename.js"

test("IPD cloth picker searches only enabled cloth items", () => {
	const cloth = CLOTH_COLUMNS.find((column) => column.key === "cloth")
	assert.equal(cloth.doctype, "Item")
	assert.deepEqual(cloth.filters, { is_cloth_item: 1, disabled: 0 })
})

test("Desk IPD cloth detail query filters enabled cloth items", () => {
	const source = readFileSync(new URL("../../essdee_yrp/public/js/item_production_detail.js", import.meta.url), "utf8")
	assert.match(source, /set_query\("cloth", "cloth_detail", \(\) => \(\{ filters: \{ is_cloth_item: 1, disabled: 0 \} \}\)\)/)
})
