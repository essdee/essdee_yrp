import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import { Vue, findNodes, loadComponent, mountComponent } from "../../scripts/helpers/vue_renderer.mjs"
import { itemTableProblems, itemTableSaveValues, itemTableValues } from "../src/departments/purchase/item/itemTables.js"

const departments = ["accounts", "merch", "merch-pd", "merch-purchase", "planning", "purchase", "quality"]
const source = (path) => readFileSync(new URL(`../src/departments/${path}`, import.meta.url), "utf8")
const yarnMessages = (values) => itemTableProblems({ stock_uom: "Kg", ...values }).filter((problem) => problem.field === "yarn_ratio_details").map((problem) => problem.message)
const stub = (type) => (props, { slots }) => Vue.h(type, props, Object.values(slots || {}).map((slot) => slot?.()))

test("a cloth that is also a purchase item needs no yarn ratio", () => {
	assert.deepEqual(yarnMessages({ is_cloth_item: 1, is_purchase_item: 1, yarn_ratio_details: [] }), [])
	assert.deepEqual(yarnMessages({ is_cloth_item: 1, is_purchase_item: 1, yarn_ratio_details: [{ yarn_item: "Yarn", ratio: 50 }] }), ["Yarn Ratio total must be exactly 100%. Current total is 50%."])
	assert.deepEqual(yarnMessages({ is_cloth_item: 1, is_purchase_item: 1, yarn_ratio_details: [{ yarn_item: "", ratio: 100 }] }), ["Row 1: select a unique Yarn Item and a Ratio greater than zero."])
	assert.deepEqual(yarnMessages({ is_cloth_item: 1, is_purchase_item: 0, yarn_ratio_details: [] }), ["Add at least one Yarn Ratio row for a Cloth Item."])
})

test("Is Purchase Item loads, defaults to ticked and is saved with the yarn rows", () => {
	assert.equal(itemTableValues({}).is_purchase_item, 1)
	assert.equal(itemTableValues({ is_purchase_item: 0 }).is_purchase_item, 0)
	const saved = itemTableSaveValues({ is_cloth_item: 1, is_purchase_item: 1, yarn_ratio_details: [{ name: "row", yarn_item: "Yarn", ratio: 100 }] })
	assert.equal(saved.is_purchase_item, 1)
	assert.deepEqual(saved.yarn_ratio_details, [{ name: "row", yarn_item: "Yarn", ratio: 100 }])
})

function mountFields(props) {
	const component = loadComponent(new URL("../src/departments/purchase/item/ItemMasterFields.vue", import.meta.url).pathname, {
		"primevue/checkbox": stub("checkbox"), "primevue/inputnumber": stub("inputnumber"), "primevue/message": stub("message"), "primevue/textarea": stub("textarea"),
		"../../../api/purchase.js": { searchItemEditorLinks: () => [] },
		"../../../components/common/LinkField.vue": stub("linkfield"),
		"../../../components/common/MultiSelectField.vue": stub("multiselect"),
		"../../../utils/documentOverview.js": { formatDocumentOverviewValue: ({ value }) => String(value) },
		"./ItemTableCard.vue": stub("card"),
	})
	return mountComponent(component, { part: "details", fields: { is_purchase_item: { label: "Allow Purchase" }, is_cloth_item: { label: "Is Cloth Item" } }, ...props })
}
const textOf = (node) => node.text + node.children.map(textOf).join("")

test("Is Purchase Item is an editable checkbox next to Is Cloth Item", () => {
	const values = Vue.reactive({ is_cloth_item: 1, is_purchase_item: 0 })
	const root = mountFields({ values, editable: true })
	const labels = findNodes(root, (node) => node.type === "label" && node.props.class === "item-master-check")
	assert.deepEqual(labels.slice(-2).map(textOf), ["Is Cloth Item", "Is Purchase Item"])
	findNodes(labels.at(-1), (node) => node.type === "checkbox")[0].props["onUpdate:modelValue"](true)
	assert.equal(values.is_purchase_item, 1)
})

test("Is Purchase Item is shown on the Item page", () => {
	const root = mountFields({ values: { is_purchase_item: 1 } })
	assert.ok(findNodes(root, (node) => node.type === "dt").map(textOf).includes("Is Purchase Item"))
})

test("both Item pages show the yarn ratio for every cloth", () => {
	assert.match(source("purchase/ItemEditorPage.vue"), /<ItemYarnRatio v-if="Number\(form\.is_cloth_item\)"/)
	assert.match(source("purchase/ItemPage.vue"), /<ItemYarnRatio v-if="Number\(values\.is_cloth_item\)"/)
})

for (const department of departments) {
	test(`${department}: Build Cloth Programs accepts a purchased cloth without a yarn ratio`, async () => {
		const { clothErrors } = await import(`../src/departments/${department}/lot/clothProgram.js`)
		const cloth = { item_yarns: [], cloth_per_kg_yarn: 1, knitting_process: "Knitting", required_colours: [], profile: {} }
		assert.ok(clothErrors(cloth).item_yarns)
		assert.deepEqual(clothErrors({ ...cloth, is_yarn_ratio_optional: true }), {})
		assert.ok(clothErrors({ ...cloth, is_yarn_ratio_optional: true, item_yarns: [{ yarn_item: "Yarn", ratio: 60 }] }).item_yarns)
	})

	test(`${department}: the cloth program dialog builds a purchased cloth without a yarn ratio`, async () => {
		for (const optional of [true, false]) {
			const calls = []
			const context = { defaults: { knitting_process: "Knitting" }, cloths: [{ cloth_item: "Cloth", label: "Main", item_yarns: [], is_yarn_ratio_optional: optional, required_colours: [], required_routes: [] }] }
			const component = loadComponent(new URL(`../src/departments/${department}/lot/ClothProgramDialog.vue`, import.meta.url).pathname, {
				"primevue/button": stub("button"), "primevue/dialog": stub("dialog"), "primevue/inputnumber": stub("inputnumber"),
				"primevue/usetoast": { useToast: () => ({ add: () => {} }) },
				"../../../components/common/LinkField.vue": stub("linkfield"),
				"../../../api/frappe.js": { callMethod: async (method) => { calls.push(method.split(".").pop()); return context } },
				"./clothProgram.js": { contextExcessPercentage: () => 0 },
			})
			globalThis.document ??= { querySelector: () => null }
			const root = mountComponent(component, { visible: true, lot: "LOT-1" })
			const settle = async () => { for (let i = 0; i < 4; i++) await new Promise((resolve) => setImmediate(resolve)); await Vue.nextTick() }
			findNodes(root, (node) => node.type === "dialog")[0].props.onShow()
			await settle()
			assert.equal(textOf(root).includes("Configure a Yarn Ratio"), !optional)
			findNodes(root, (node) => node.type === "button" && node.props.label === "Build")[0].props.onClick()
			await settle()
			assert.equal(calls.includes("build_cloth_programs"), optional)
		}
	})
}
