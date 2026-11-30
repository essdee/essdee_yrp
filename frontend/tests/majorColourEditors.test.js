import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { findNodes, loadComponent, mountComponent } from "../../scripts/helpers/vue_renderer.mjs"
import * as sewingQuantityTotals from "../src/departments/sewing/sewingQuantityTotals.js"
import { attributeDisplay } from "../src/utils/attributeDisplay.js"

const read = (path) => readFileSync(new URL(`../src/${path}`, import.meta.url), "utf8")
const textContent = (node) => node.type === "comment" ? "" : node.text + node.children.map(textContent).join("")
const cpmRow = { name: "Casual Designer vest - 6", attributes: { Stage: "Cut", Panel: "Front", Colour: "White" }, set_combination: "{\n \"major_colour\": \"Airforce Navy\"\n}", dimensions: { received_type: "Accepted" } }

function workspaceIdentityValue(path) {
	const fn = read(path).match(/function identityValue\(row, column\) \{[\s\S]*?\n\}/)[0]
	return new Function("attributeDisplay", `${fn}\nreturn identityValue`)(attributeDisplay)
}

for (const path of ["departments/fabric-store/DeliveryChallanWorkspace.vue", "departments/fabric-store/GoodsReceivedNoteWorkspace.vue"]) {
	test(`${path} editable matrix shows the major colour beside the colour`, () => {
		const identityValue = workspaceIdentityValue(path)
		assert.equal(identityValue(cpmRow, { key: "Colour", source: "attributes" }), "White (Airforce Navy)")
		assert.equal(identityValue(cpmRow, { key: "Panel", source: "attributes" }), "Front")
		assert.equal(identityValue(cpmRow, { key: "received_type", source: "dimensions" }), "Accepted")
		assert.equal(identityValue({ ...cpmRow, attributes: { Colour: "" } }, { key: "Colour", source: "attributes" }), "—")
	})
}

test("closed Work Order GRN editor shows the major colour beside the colour", () => {
	const Editor = loadComponent("frontend/src/departments/sewing/components/ClosedWorkOrderGrnEditor.vue", {
		"../../../components/common/FormField.vue": () => null,
		"../sewingQuantityTotals.js": sewingQuantityTotals,
	})
	const root = mountComponent(Editor, { values: {}, namingField: {}, groups: [{ attributes: ["Panel", "Colour"], items: [{ ...cpmRow, values: { default: { qty: 0 } } }] }] })
	const cells = findNodes(root, (node) => node.type === "td").map(textContent)
	assert.ok(cells.includes("White (Airforce Navy)"), cells.join(" | "))
})

test("DC, WO and GRN item editors render attribute cells through attributeDisplay", () => {
	for (const path of [
		"components/stock/StockItemComposer.vue",
		"departments/cutting/WorkOrderDeliveryMatrix.vue",
		"departments/sewing/components/ClosedWorkOrderGrnEditor.vue",
	]) {
		const source = read(path)
		assert.match(source, /attributeDisplay\(row, attribute\)/, path)
		assert.doesNotMatch(source, /<td v-for="attribute in group\.attributes[^"]*" :key="attribute"[^>]*>\{\{ row\.attributes\?\.\[attribute\]/, path)
	}
})
