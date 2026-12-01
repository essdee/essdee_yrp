import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { searchDias } from "../src/departments/fabric-store/grnActualDia.js"

const dias = ["18 Dia", "20 Dia", "22 Dia", "24 Dia", "26 Dia", "28 Dia", "30 Dia"]

test("Actual Dia search finds a typed dia first and keeps the same value", () => {
	assert.deepEqual(searchDias(dias, "26").map((option) => option.name), ["26 Dia"])
	assert.deepEqual(searchDias(dias, "26")[0], { name: "26 Dia", label: "26 Dia" })
	assert.deepEqual(searchDias(dias, "dia").map((option) => option.name), dias)
	assert.deepEqual(searchDias(dias, "").map((option) => option.name), dias)
	assert.deepEqual(searchDias(["126 Dia", "26 Dia"], "26").map((option) => option.name), ["26 Dia", "126 Dia"])
})

test("GRN Actual Dia pickers use the type-to-search link field", () => {
	const source = readFileSync(new URL("../src/departments/fabric-store/GoodsReceivedNoteWorkspace.vue", import.meta.url), "utf8")
	assert.doesNotMatch(source, /<Select[^>]*(Actual Dia|Dia to add|splitDraft\.dia)/)
	const pickers = source.split("\n").filter((line) => line.includes("<LinkField") && line.includes("searchDias("))
	assert.equal(pickers.length, 3)
	for (const label of ['aria-label="Actual Dia"', 'aria-label="Dia to add"', 'v-model="splitDraft.dia"']) {
		assert.ok(pickers.some((line) => line.includes(label) && line.includes(':allow-create="false"')), label)
	}
})
