import assert from "node:assert/strict"
import test from "node:test"
import { addWeightCellKey, addWeightKey, previewAdditions, previewAddWeightDrafts, previewCellDrafts, previewEditedColours } from "../src/engine/lotClothProgram.js"

const preview = {
	tables: [
		{
			cloth_item: "Cloth",
			colours: ["Navy", "Red"],
			fabric_groups: [
				{ fabric_type: "Main Fabric", additions: { Navy: 22, Red: 0 } },
				{ fabric_type: "Folding Fabric", additions: { Navy: 0, Red: -4 } },
			],
		},
	],
}

test("popup Add Weight inputs start from the preview's kg per fabric type and colour", () => {
	assert.deepEqual(previewAddWeightDrafts(preview), {
		"Cloth\u0000Main Fabric\u0000Navy": 22,
		"Cloth\u0000Main Fabric\u0000Red": 0,
		"Cloth\u0000Folding Fabric\u0000Navy": 0,
		"Cloth\u0000Folding Fabric\u0000Red": -4,
	})
})

test("Calculate and Save send every fabric type and colour, keeping negative kg", () => {
	const drafts = { ...previewAddWeightDrafts(preview), "Cloth\u0000Main Fabric\u0000Red": 5 }
	assert.deepEqual(previewAdditions(preview, drafts).totals, [
		{ cloth_item: "Cloth", fabric_type: "Main Fabric", colour: "Navy", additional_weight: 22 },
		{ cloth_item: "Cloth", fabric_type: "Main Fabric", colour: "Red", additional_weight: 5 },
		{ cloth_item: "Cloth", fabric_type: "Folding Fabric", colour: "Navy", additional_weight: 0 },
		{ cloth_item: "Cloth", fabric_type: "Folding Fabric", colour: "Red", additional_weight: -4 },
	])
	assert.deepEqual(previewAdditions(preview, drafts).cells, [])
})

test("a colourless cloth sends an empty colour, not the No Colour label", () => {
	const colourless = { tables: [{ cloth_item: "Rib", colours: ["No Colour"], fabric_groups: [{ fabric_type: "Main Fabric", additions: { "No Colour": 3 } }] }] }
	assert.deepEqual(previewAdditions(colourless, previewAddWeightDrafts(colourless)).totals, [
		{ cloth_item: "Rib", fabric_type: "Main Fabric", colour: "", additional_weight: 3 },
	])
})

const cellPreview = {
	tables: [
		{
			cloth_item: "Cloth",
			colours: ["Navy", "Red"],
			fabric_groups: [
				{
					fabric_type: "Main Fabric",
					additions: { Navy: 10, Red: 0 },
					edited_colours: ["Navy"],
					routes: [
						{ dia: "14 Dia", additions: { Navy: 6, Red: 0 } },
						{ dia: "19 Dia", additions: { Navy: 4 } },
					],
				},
			],
		},
	],
}

test("each demanded Dia cell starts from the preview's added kg", () => {
	assert.deepEqual(previewCellDrafts(cellPreview), {
		[addWeightCellKey("Cloth", "Main Fabric", "Navy", "14 Dia")]: 6,
		[addWeightCellKey("Cloth", "Main Fabric", "Red", "14 Dia")]: 0,
		[addWeightCellKey("Cloth", "Main Fabric", "Navy", "19 Dia")]: 4,
	})
	assert.deepEqual(previewEditedColours(cellPreview), { [addWeightKey("Cloth", "Main Fabric", "Navy")]: true })
})

test("an edited colour sends its cells and their sum as its total", () => {
	const cells = { ...previewCellDrafts(cellPreview), [addWeightCellKey("Cloth", "Main Fabric", "Navy", "19 Dia")]: 9 }
	const additions = previewAdditions(cellPreview, previewAddWeightDrafts(cellPreview), cells, previewEditedColours(cellPreview))
	assert.deepEqual(additions.totals, [
		{ cloth_item: "Cloth", fabric_type: "Main Fabric", colour: "Navy", additional_weight: 15 },
		{ cloth_item: "Cloth", fabric_type: "Main Fabric", colour: "Red", additional_weight: 0 },
	])
	assert.deepEqual(additions.cells, [
		{ cloth_item: "Cloth", fabric_type: "Main Fabric", colour: "Navy", dia: "14 Dia", additional_weight: 6 },
		{ cloth_item: "Cloth", fabric_type: "Main Fabric", colour: "Navy", dia: "19 Dia", additional_weight: 9 },
	])
})
