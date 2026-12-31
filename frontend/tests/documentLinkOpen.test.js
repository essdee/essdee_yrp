import assert from "node:assert/strict"
import { readFileSync, readdirSync } from "node:fs"
import { resolve } from "node:path"
import test from "node:test"
import { Vue, findNodes, loadComponent, mountComponent } from "../../scripts/helpers/vue_renderer.mjs"
import * as autocompleteKeys from "../src/components/common/autocompleteKeys.js"
import * as childFields from "../src/components/common/childTableFields.js"
import * as grid from "../src/components/common/entryGrid.js"
import * as values from "../src/utils/documentValues.js"
import * as quickEntry from "../src/utils/quickEntry.js"
import * as targets from "../src/utils/linkTarget.js"

const SRC = resolve("frontend/src")
const links = root => findNodes(root, node => node.type === "a")
const text = node => node.text + node.children.map(text).join("")
const tick = async () => { await new Promise(done => setTimeout(done, 5)); await Vue.nextTick() }
const control = () => null

async function readable(allowed, run) {
	const previous = globalThis.window
	globalThis.window = {
		frappe: { boot: { user: { can_read: allowed } } },
		matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
		addEventListener() {}, removeEventListener() {},
	}
	try { await run() } finally { globalThis.window = previous }
}

/** The real title composable over a fake link search. */
function titleModule(searchLink) {
	const source = readFileSync(`${SRC}/composables/useLinkTitle.js`, "utf8").replace(/^import .*$/gm, "").replace("export function", "function")
	return new Function("computed", "reactive", "toValue", "watch", "searchLink", "canReadDoctype", `${source}\nreturn { useLinkTitle }`)(
		Vue.computed, Vue.reactive, Vue.toValue, Vue.watch, searchLink, targets.canReadDoctype)
}

function component(path, { router, titles, autocomplete, modules = {} } = {}) {
	return loadComponent(`${SRC}/${path}.vue`, {
		"vue-router": { useRouter: () => ({ push: router || (() => {}) }) },
		"primevue/button": control, "primevue/inputnumber": control, "primevue/inputtext": control, "primevue/select": control,
		"primevue/textarea": control, "primevue/toggleswitch": control, "./DateField.vue": control, "./DateTimeField.vue": control, "./TimeField.vue": control,
		"primevue/autocomplete": autocomplete || { setup: () => () => Vue.h("input") },
		"./autocompleteKeys.js": autocompleteKeys, "../../utils/quickEntry.js": quickEntry, "../../utils/documentValues.js": values,
		"./childTableFields.js": childFields, "./entryGrid.js": grid, "./asyncQuickEntryDialog.js": control,
		"../../api/frappe.js": { invalidatePendingReads() {}, searchLink: async () => [] },
		...(titles ? { "../../composables/useLinkTitle.js": titles } : {}),
		...modules,
	})
}
const isNewTab = anchor => anchor.props.target === "_blank" && anchor.props.rel === "noopener"

test("a value picked in an unsaved form opens in a new tab and leaves the form alone", () => readable(["Supplier"], async () => {
	const pushed = [], form = Vue.reactive({ supplier: "", comments: "typed" })
	const FormField = component("components/common/FormField", { router: route => pushed.push(route) })
	const root = mountComponent({ setup: () => () => Vue.h(FormField, {
		field: { fieldname: "supplier", fieldtype: "Link", options: "Supplier" }, form, modelValue: form.supplier,
		"onUpdate:modelValue": value => { form.supplier = value },
	}) }, {})
	assert.equal(links(root).length, 0, "nothing to open before a value is picked")
	form.supplier = "S/1"
	await Vue.nextTick()
	const [anchor] = links(root)
	assert.equal(anchor.props.href, "/web/merch/suppliers/S%2F1")
	assert.ok(isNewTab(anchor))
	let prevented = false
	for (const handler of [anchor.props.onClick].flat()) handler({ button: 0, preventDefault() { prevented = true } })
	assert.equal(prevented, false, "the browser opens the tab")
	assert.deepEqual(pushed, [])
	assert.deepEqual({ ...form }, { supplier: "S/1", comments: "typed" })
	form.supplier = ""
	await Vue.nextTick()
	assert.equal(links(root).length, 0, "clearing the field removes the link")
}))

test("rows of an unsaved child table open their picked value, saved rows keep the same-tab link", () => readable(["Item"], async () => {
	const ChildGridTable = { props: ["rows"], setup: (props, { slots }) => () => props.rows.map((data, index) => slots["cell-item"]({ data, index })) }
	const table = component("components/common/ChildTableField", { modules: { "./childGrid/ChildGridTable.vue": ChildGridTable } })
	const props = { field: { fieldname: "items", options: "Row" }, modelValue: [{ item: "A/B" }, { item: "" }], childMeta: { fields: [{ fieldname: "item", fieldtype: "Link", options: "Item", in_list_view: 1 }] } }
	const editing = links(mountComponent(table, props))
	assert.deepEqual(editing.map(node => node.props.href), ["/web/purchase/items/A%2FB"])
	assert.ok(isNewTab(editing[0]))
	const saved = links(mountComponent(table, { ...props, disabled: true }))
	assert.equal(saved.length, 1)
	assert.equal(saved[0].props.target, undefined)
}))

test("grid cells open in a new tab only while the grid is editable", () => readable(["Item"], () => {
	const EntryGrid = component("components/common/EntryGrid", { modules: { "./LinkField.vue": control } })
	const props = { rows: [{ key: "r1", label: "First" }], columns: [{ key: "item", label: "Item", type: "link", doctype: "Item", fieldtype: "Link", options: "Item" }], modelValue: { r1: { item: "ITEM/1" } } }
	assert.ok(isNewTab(links(mountComponent(EntryGrid, { ...props, readonly: false }))[0]))
	assert.equal(links(mountComponent(EntryGrid, { ...props, readonly: true }))[0].props.target, undefined)
}))

test("attribute value text and unreadable doctypes never get an open icon", () => {
	assert.equal(targets.documentLinkTarget("Item Attribute Value", "Black"), null)
	return readable(["Item Attribute Value"], () => {
		const OpenDocumentLink = component("components/common/OpenDocumentLink")
		for (const doctype of ["Item Attribute Value", "Supplier"]) assert.equal(links(mountComponent(OpenDocumentLink, { doctype, name: "Black" })).length, 0)
		assert.equal(links(mountComponent(component("components/common/LinkField"), { doctype: "Item Attribute Value", modelValue: "Black" })).length, 0)
	})
})

test("a loaded code shows the record's title; records shown together share one request", () => readable(["Supplier", "Purchase Order"], async () => {
	const calls = [], shown = []
	const titles = titleModule(async (doctype, query, filters) => {
		calls.push([doctype, filters.name[1]])
		return filters.name[1].map(name => ({ name, label: `Title of ${name}` }))
	})
	const autocomplete = { props: ["modelValue"], setup: props => () => { shown.push(props.modelValue?.label ?? props.modelValue); return Vue.h("input") } }
	const LinkField = component("components/common/LinkField", { titles, autocomplete })
	const DocumentLink = component("components/common/DocumentLink", { titles })
	const field = mountComponent(LinkField, { doctype: "Supplier", modelValue: "S-1" })
	const cell = mountComponent(DocumentLink, { doctype: "Supplier", name: "S-2", label: "S-2" })
	const named = mountComponent(DocumentLink, { doctype: "Supplier", name: "S-3", label: "Own label" })
	const order = mountComponent(DocumentLink, { doctype: "Purchase Order", name: "PO-1" })
	assert.equal(shown.at(-1), "S-1")
	await tick()
	assert.equal(shown.at(-1), "Title of S-1")
	assert.equal(text(links(cell)[0]), "Title of S-2")
	assert.equal(text(links(named)[0]), "Own label")
	assert.equal(text(links(order)[0]), "PO-1", "documents keep their number")
	assert.equal(links(field)[0].props["aria-label"], "Open S-1")
	assert.deepEqual(calls, [["Supplier", ["S-1", "S-2"]]])
}))

test("a late title never replaces text being typed", () => readable(["Supplier"], async () => {
	let answer, type
	const shown = []
	const titles = titleModule(() => new Promise(done => { answer = done }))
	const autocomplete = { props: ["modelValue"], emits: ["update:modelValue"], setup(props, { emit }) { type = value => emit("update:modelValue", value); return () => { shown.push(props.modelValue?.label ?? props.modelValue); return Vue.h("input") } } }
	mountComponent(component("components/common/LinkField", { titles, autocomplete }), { doctype: "Supplier", modelValue: "S-1" })
	await tick()
	type("abc")
	answer([{ name: "S-1", label: "Title" }])
	await tick()
	assert.equal(shown.at(-1), "abc")
}))

test("only filters, HR pickers and attribute text hide the open icon", () => {
	const kept = /[rR]eport|Listview|EntryGrid|FinishingReworkDetails|payroll|laysheet-grammage|WipLinkMultiSelect|OrderedProcessSelect|WorkOrderBulkClose|TimeAndActionSheet|TimeAndActionQueue|SewingPending|SewingEntries|WorkEntryEmployeeCombo|BoxStickerPrintPage|\/reports\//
	const hidden = []
	for (const file of readdirSync(SRC, { recursive: true }).filter(path => path.endsWith(".vue") && !kept.test(path))) {
		const source = readFileSync(`${SRC}/${file}`, "utf8")
		for (const [tag] of source.matchAll(/<(?:LinkField|FormField)\b(?:[^>"]|"[^"]*")*>/g)) {
			if (tag.includes(':show-open-button="false"') && !tag.includes('doctype="Item Attribute Value"') && !tag.includes('v-model="filters.lot"')) hidden.push(file)
		}
	}
	assert.deepEqual(hidden, [])
})

for (const [path, doctype, name] of [
	["fabric-store/GoodsReceivedNoteWorkspace", "SD YRP Lot", "row.dimensions[lotFieldname]"],
	["cutting/simple/SimpleGoodsReceivedNoteWorkspace", "SD YRP Lot", "row.dimensions[lotFieldname]"],
	["cutting/simple/SimpleEntryDialog", "YRP Work Order", "workOrder"],
	["cutting/simple/SimpleEntryDialog", "SD YRP Cutter", "cutter"],
	["cutting/simple/SimpleAddLotDialog", "Supplier", "supplier"],
]) test(`${path} dropdown opens the chosen ${doctype}`, () => {
	assert.ok(readFileSync(`${SRC}/departments/${path}.vue`, "utf8").includes(`<OpenDocumentLink doctype="${doctype}" :name="${name}" />`))
})

for (const [path, expected] of Object.entries({
	"cutting/CpmMovementDialog": ["SD YRP Lot", "Item", "Supplier", "Warehouse"],
	"cutting/CpmMovementTransactionDialog": ["YRP Work Order"],
	"cutting/CpmStockOperationDialog": ["SD YRP Cutting Plan", "SD YRP Lot", "Warehouse"],
	"cutting/WorkOrderDeliveryDialog": ["YRP Work Order", "Supplier", "Warehouse"],
	"cutting/simple/SimpleEntriesTable": ["YRP Work Order"],
	"cutting/simple/SimpleLotPage": ["Item", "YRP Item Production Detail"],
	"cutting/simple/SimpleLotTransferDialog": ["Item", "Warehouse", "YRP Received Type"],
	"cut-panel-store/CutBundleEditDialog": ["Item"],
	"cut-panel-store/CutPanelMovementDialog": ["Item"],
	"fabric-bill/FabricBillPage": ["SD YRP Lot", "YRP Process", "Supplier"],
	"fabric-store/DeliveryChallanReturnDialog": ["Item"],
	"fabric-store/DeliveryChallanReturnPanel": ["Item"],
	"fabric-store/GrnFgStockDialog": ["SD YRP Lot", "YRP Received Type"],
	"fabric-store/GrnManualConsumption": ["Item", "SD YRP Lot", "YRP Received Type"],
	"fabric-store/InspectionEntryPanel": ["Item", "SD YRP Lot", "Warehouse"],
	"fabric-store/WorkOrderMaterialReceiptDialog": ["Item"],
	"fabric-store/WorkOrderRecalculateDialog": ["Item"],
	"fabric-store/WorkOrderSecondaryQtyDialog": ["Item"],
	"fabric-store/material-request/MaterialRequestPage": ["Item", "SD YRP Lot"],
	"fabric-store/material-request/WorkOrderMaterialRequestDetailDialog": ["SD YRP Lot", "YRP Process", "Supplier", "Item"],
	"fabric-store/material-request/WorkOrderMaterialRequestDialog": ["SD YRP Lot", "YRP Process", "Supplier"],
	"finishing/components/FinishingItemGroups": ["Item", "YRP Received Type"],
	"finishing/plan/FinishingOldLotTab": ["Item", "YRP Received Type"],
	"merch-pd/wo-assignment/WoAssignmentPage": ["YRP Process", "Supplier", "Item"],
	"merch-purchase/po-material-request/PoMaterialRequestYarnTable": ["SD YRP Lot", "Item"],
	"merch/ipd/approval/IpdApprovalSection": ["Item", "YRP Process"],
	"merch/ipd/approval/IpdApprovalWorkOrders": ["YRP Work Order", "YRP Process", "Supplier", "SD YRP Lot"],
	"merch/ipd/sections/BomMappingDialog": ["Item"],
	"merch/ipd/sections/IpdProcessesSection": ["YRP Process"],
	"planning/action-master/ActionMasterSteps": ["SD YRP Action", "Department"],
	"sewing/plan/SewingClosedWorkOrderGrn": ["YRP Work Order", "Supplier", "SD YRP Lot", "Item", "YRP Process"],
	"sewing/plan/SewingDataEntry": ["YRP Work Order", "Item", "SD YRP Lot"],
	"work-entry/CuttingEntryEditorPage": ["SD YRP Lot", "Item"],
	"work-entry/WorkEntryEditorPage": ["SD YRP Lot", "Item"],
	"work-entry/WorkEntryRateDialog": ["Item"],
})) test(`${path} shows its linked records as links`, () => {
	const source = readFileSync(`${SRC}/departments/${path}.vue`, "utf8")
	assert.match(source, /import DocumentLink from/)
	for (const doctype of expected) assert.ok(source.includes(`<DocumentLink doctype="${doctype}"`) || source.includes(`<DocumentLink v-else doctype="${doctype}"`) || source.includes(`<DocumentLink v-if="option.lot" doctype="${doctype}"`), doctype)
})
