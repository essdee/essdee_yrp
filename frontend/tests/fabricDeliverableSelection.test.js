import assert from "node:assert/strict"
import test from "node:test"

import {
	buildFabricPayload, canCalculateFabric, fabricContractItemText, fabricContractLists, fabricDeliverableReceivables, fabricSortedReceivables, fabricYarnTotals, hydrateFabricRows,
} from "../src/departments/fabric-store/fabricCalculate.js"
import { fabricClothTotal } from "../src/departments/fabric-store/workOrderTotals.js"

const colours = ["Navy", "Maroon", "Black"]
const dias = ["24 Dia", "26 Dia"]

function knittingRow(saved = {}, rowDias = dias) {
	return {
		fabric_row: "FABRIC-1", kind: "knitting", cloth_item: "30's OE Cloth", manual_io: true, reference_routed: true, has_colour: true,
		qty_rows: colours.flatMap((colour) => rowDias.map((dia) => ({
			key: `${colour}-${dia}`, output_item: "30's OE Cloth", output_uom: "Kg", out_attrs: { Dia: dia }, knit_colour: colour,
			reference_item_variant: `Cloth-${dia}-${colour}`, prefill: 10, program: 10, is_saved: Boolean(saved[colour]),
			knitting_inputs: [{ key: "input:0", item: "Yarn 30's OE", attrs: { Colour: colour }, uom: "Kg", qty_per_output: 1, prefill: 10 }],
		}))),
	}
}

function hydrated(saved, rowDias) {
	return hydrateFabricRows({ rows: [knittingRow(saved, rowDias)] })[0]
}

function deliverable(row, colour) {
	return row.manualEntry.manualDeliverables.find((item) => item.attrs.Colour === colour)
}

function receivableColours(row) {
	return fabricContractLists(row)[1].items.map((item) => [item.attrs.Colour, item.attrs.Dia])
}

test("each yarn deliverable maps to the receivables sharing its routes", () => {
	const row = hydrated()
	const navy = fabricDeliverableReceivables(row, deliverable(row, "Navy"))
	assert.deepEqual(navy.map((item) => [item.attrs.Colour, item.attrs.Dia]), [["Navy", "24 Dia"], ["Navy", "26 Dia"]])
})

test("no deliverable is ticked by default, so no receivable shows", () => {
	const row = hydrated()
	assert.ok(row.manualEntry.manualDeliverables.every((item) => item.selected === false))
	assert.deepEqual(receivableColours(row), [])
	assert.equal(fabricClothTotal(row), 0)
	assert.equal(fabricYarnTotals(row).total, 0)
	assert.equal(canCalculateFabric([row]), false)
})

test("ticking deliverables shows only their receivables and totals", () => {
	const row = hydrated()
	deliverable(row, "Navy").selected = true
	assert.deepEqual(receivableColours(row), [["Navy", "24 Dia"], ["Navy", "26 Dia"]])
	deliverable(row, "Maroon").selected = true
	assert.deepEqual(receivableColours(row), [["Navy", "24 Dia"], ["Navy", "26 Dia"], ["Maroon", "24 Dia"], ["Maroon", "26 Dia"]])
	assert.equal(fabricClothTotal(row), 40)
	assert.deepEqual(fabricYarnTotals(row).items.map((item) => item.qty), [40])
	assert.equal(fabricYarnTotals(row).total, 40)
})

test("unticked deliverables and their receivables stay out of the payload", () => {
	const row = hydrated()
	deliverable(row, "Navy").selected = true
	const [payload] = buildFabricPayload({}, [row]).rows
	assert.deepEqual(payload.entries.map((entry) => [entry.key, entry.qty, entry.inputs[0].qty]), [["Navy-24 Dia", 10, 10], ["Navy-26 Dia", 10, 10]])
})

test("recalculation pre-ticks deliverables whose stored receivables carry quantity", () => {
	const row = hydrated({ Maroon: true })
	assert.deepEqual(row.manualEntry.manualDeliverables.filter((item) => item.selected).map((item) => item.attrs.Colour), ["Maroon"])
	assert.deepEqual(receivableColours(row), [["Maroon", "24 Dia"], ["Maroon", "26 Dia"]])
})

test("contract rows lead with Colour and Dia and keep the item as the subtitle", () => {
	const row = hydrated()
	deliverable(row, "Black").selected = true
	assert.deepEqual(fabricContractItemText(deliverable(row, "Black")), { title: "Black", subtitle: "Yarn 30's OE" })
	assert.deepEqual(fabricContractItemText(fabricContractLists(row)[1].items[0]), { title: "Black · 24 Dia", subtitle: "30's OE Cloth" })
	assert.deepEqual(fabricContractItemText({ item: "Yarn", attrs: {} }), { title: "Yarn", subtitle: "" })
})

test("receivables sort by deliverable order then Dia ascending, numerically", () => {
	const row = hydrated({}, ["100 Dia", "26 Dia", "24 Dia"])
	const order = fabricSortedReceivables(row).map((item) => `${item.attrs.Colour} ${item.attrs.Dia}`)
	assert.deepEqual(order, ["Navy 24 Dia", "Navy 26 Dia", "Navy 100 Dia", "Maroon 24 Dia", "Maroon 26 Dia", "Maroon 100 Dia", "Black 24 Dia", "Black 26 Dia", "Black 100 Dia"])
	deliverable(row, "Navy").selected = true
	row.manualEntry.manualReceivables.find((item) => item.attrs.Dia === "26 Dia" && item.attrs.Colour === "Navy").qty = 7
	const [payload] = buildFabricPayload({}, [row]).rows
	assert.equal(payload.entries.find((entry) => entry.key === "Navy-26 Dia").qty, 7)
})
