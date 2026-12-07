import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"
import vm from "node:vm"
import { createMemoryHistory, createRouter } from "vue-router"

import { ACCOUNTS_ROUTES } from "../src/departments/accounts/accountsViews.js"
import { MERCH_PD_ROUTES } from "../src/departments/merch-pd/merchPdRoutes.js"
import { MERCH_PURCHASE_ROUTES } from "../src/departments/merch-purchase/merchPurchaseRoutes.js"
import { MERCH_ROUTES } from "../src/departments/merch/merchRoutes.js"
import { PD_ROUTES } from "../src/departments/pd/pdViews.js"
import { PLANNING_ROUTES } from "../src/departments/planning/planningViews.js"
import { PURCHASE_ROUTES } from "../src/departments/purchase/purchaseRoutes.js"
import { QUALITY_ROUTES } from "../src/departments/quality/qualityRoutes.js"
import { departments } from "../src/departments/registry.js"
import { FABRIC_BILL_DEPARTMENT_ROUTES, fabricBillRoutesFor, FABRIC_STORE_FABRIC_BILL_ROUTES, MERCH_FABRIC_BILL_ROUTES, PURCHASE_FABRIC_BILL_ROUTES, canActOnWorkOrder, canLinkWorkOrder, workOrderOption, imageCountLabel, lotsSummary, supplierLabel, workOrderDefaults } from "../src/departments/fabric-bill/fabricBillViews.js"
import { merchLauncherItems, visibleMerchLauncherItems } from "../src/departments/merch/merchViews.js"
import { merchPurchaseLauncherItems } from "../src/departments/merch-purchase/merchPurchaseViews.js"
import { FABRIC_STORE_WORKSPACE_KEYS, visibleStoreWorkspaces } from "../src/departments/fabric-store/storeWorkspaces.js"
import { PURCHASE_STORE_WORKSPACE_KEYS } from "../src/departments/purchase/purchaseViews.js"
import { getListDoctype } from "../src/router/listPermission.js"
import { webDocumentPath } from "../src/router/webDocumentRoutes.js"


function loadRouter() {
	const routerSource = readFileSync(new URL("../src/router/index.js", import.meta.url), "utf8").replace(/^import .*\n/gm, "")
		.replace(/export function /g, "function ").replace("export default router", "globalThis.router = router")
	const context = { ACCOUNTS_ROUTES, departments, PD_ROUTES, PURCHASE_ROUTES, PLANNING_ROUTES, MERCH_ROUTES, MERCH_PD_ROUTES, MERCH_PURCHASE_ROUTES, QUALITY_ROUTES, LAYOUT_UNAVAILABLE_PATH: "/not-in-your-layout",
		createRouter, createWebHistory: () => createMemoryHistory("/web/"), getLockedRedirect: () => undefined, getPermissionRedirect: () => undefined, NO_PERMISSION_PATH: "/no-permission" }
	vm.runInNewContext(routerSource, context)
	return context.router
}

test("Merch, Purchase and Fabric Store each get a Fabric Bills card when the section is readable", () => {
	const merch = visibleMerchLauncherItems({ fabric_bills: { can_read: true } }, merchLauncherItems())
	assert.deepEqual(merch.map((item) => item.to), ["/merch/fabric-bills"])
	assert.deepEqual(visibleMerchLauncherItems({ fabric_bills: { can_read: false } }, merchLauncherItems()), [])
	const sections = { fabric_bills: { can_read: true } }
	assert.ok(FABRIC_STORE_WORKSPACE_KEYS.includes("fabric_bills"))
	assert.deepEqual(visibleStoreWorkspaces(sections, { basePath: "/fabric-store", workspaceKeys: FABRIC_STORE_WORKSPACE_KEYS }).map((item) => item.to), ["/fabric-store/fabric-bills"])
	assert.deepEqual(visibleStoreWorkspaces(sections, { basePath: "/purchase", workspaceKeys: PURCHASE_STORE_WORKSPACE_KEYS }).map((item) => item.to), ["/purchase/fabric-bills"])
	assert.deepEqual(visibleStoreWorkspaces({}, { basePath: "/fabric-store", workspaceKeys: FABRIC_STORE_WORKSPACE_KEYS }), [])
})

test("Merch & Purchase shows one Fabric Bills card", () => {
	assert.equal(merchPurchaseLauncherItems().filter((item) => item.key === "fabric_bills").length, 1)
})

test("each department's bill routes reuse the shared pages; only Purchase owns Work Order pages", () => {
	assert.equal(FABRIC_BILL_DEPARTMENT_ROUTES.length, 3)
	assert.equal(MERCH_FABRIC_BILL_ROUTES.workOrderNew, "merch-work-order-new")
	assert.equal(FABRIC_STORE_FABRIC_BILL_ROUTES.workOrderNew, "fabric-work-order-new")
	assert.equal(PURCHASE_FABRIC_BILL_ROUTES.workOrderNew, "purchase-fabric-bill-work-order-new")
	assert.deepEqual(FABRIC_BILL_DEPARTMENT_ROUTES.map((routes) => routes.ownsWorkOrders), [false, true, false])
	assert.equal(PURCHASE_FABRIC_BILL_ROUTES.listPath, "/purchase/fabric-bills")
	assert.equal(fabricBillRoutesFor("purchase"), PURCHASE_FABRIC_BILL_ROUTES)
})

test("the router registers every department's bill pages under the names the pages navigate to", () => {
	const router = loadRouter()
	for (const routes of FABRIC_BILL_DEPARTMENT_ROUTES) {
		for (const [name, params, path] of [
			[routes.list, {}, routes.listPath],
			[routes.view, { fabricBillId: "FB-1" }, `${routes.listPath}/FB-1`],
			[routes.workOrderNew, {}, null],
			[routes.workOrderView, { workOrderId: "WO-1" }, null],
		]) {
			const resolved = router.resolve({ name, params })
			assert.ok(resolved.matched.length, `${routes.key}: ${name}`)
			if (path) assert.equal(resolved.path, path)
		}
		const view = router.resolve(`${routes.listPath}/FB-1`)
		assert.deepEqual({ ...view.matched[0].props.default(view) }, { fabricBillId: "FB-1", departmentKey: routes.key })
	}
	assert.equal(router.resolve("/purchase/fabric-bills/work-orders/WO-1").name, "purchase-fabric-bill-work-order")
	assert.equal(router.resolve("/merch/fabric-bills/new").name, "merch-fabric-bill", "no new-bill page: /new is just a bill name")
})

test("bill lists are gated by Fabric Bill read permission and records open in the department", () => {
	assert.equal(getListDoctype("/merch/fabric-bills"), "SD YRP Fabric Bill")
	assert.equal(webDocumentPath("SD YRP Fabric Bill", "FB-1", "/web/purchase/lots"), "/web/purchase/fabric-bills/FB-1")
	assert.equal(webDocumentPath("SD YRP Fabric Bill", "FB-1", "/web/fabric-store"), "/web/fabric-store/fabric-bills/FB-1")
	assert.equal(webDocumentPath("SD YRP Fabric Bill", "FB-1", "/web/merch"), "/web/merch/fabric-bills/FB-1")
})

test("/web Fabric Bills are read-only for everyone: no create, save, delete or upload anywhere", () => {
	const read = (name) => readFileSync(new URL(`../src/departments/fabric-bill/${name}`, import.meta.url), "utf8")
	const page = read("FabricBillPage.vue")
	for (const text of ["saveFabricBill", "deleteFabricBill", "LinkMultiSelectField", "Textarea", "Delete", "DocumentActionStrip"]) assert.ok(!page.includes(text), text)
	assert.ok(!read("FabricBills.vue").includes('label="New"'))
	const images = read("FabricBillImages.vue")
	for (const text of ["uploadFile", "Take photo", "Choose from gallery", "Remove image"]) assert.ok(!images.includes(text), text)
	const api = readFileSync(new URL("../src/api/fabricBill.js", import.meta.url), "utf8")
	assert.ok(!/save_fabric_bill|delete_fabric_bill|add_fabric_bill_images/.test(api))
})

test("Create and Link Work Order show only on an Unclosed bill the user may link", () => {
	assert.equal(canActOnWorkOrder({ name: "FB-1", status: "Unclosed", can_link_work_order: true }), true)
	assert.equal(canActOnWorkOrder({ name: "FB-1", status: "Unclosed", can_link_work_order: false }), false)
	assert.equal(canActOnWorkOrder({ name: "FB-1", status: "Closed", can_link_work_order: true }), false)
	assert.equal(canActOnWorkOrder({}), false)
})

test("Close Bill asks for confirmation, calls close_bill, reloads the bill and shows server errors", () => {
	const page = readFileSync(new URL("../src/departments/fabric-bill/FabricBillPage.vue", import.meta.url), "utf8")
	assert.match(page, /<div v-if="canAct" class="fabric-bill-actions">[\s\S]*label="Close Bill"[^>]*@click="openClose"[\s\S]*?<\/div>/)
	assert.match(page, /<DocumentConfirmationDialog :visible="closeVisible"[^>]*@confirm="confirmClose">\s*<Message v-if="closeError"/)
	assert.match(page, /await closeFabricBill\(bill\.value\.name\)\s*bill\.value = \(await getFabricBill\(bill\.value\.name\)\)/)
	const api = readFileSync(new URL("../src/api/fabricBill.js", import.meta.url), "utf8")
	assert.match(api, /closeFabricBill = \(fabricBill\) => callMethod\(`\$\{METHOD\}\.close_bill`, \{ fabric_bill: fabricBill \}\)/)
})

test("bill helpers", () => {
	assert.equal(lotsSummary([]), "—")
	assert.equal(lotsSummary(["L1", "L2", "L3", "L4"]), "L1, L2, L3 +1")
	assert.equal(supplierLabel({ supplier: "S-0070", supplier_name: "Essdee Accessories Store" }), "Essdee Accessories Store")
	assert.equal(supplierLabel({ supplier: "S-0070" }), "S-0070")
	assert.equal(supplierLabel({}), "—")
	assert.equal(imageCountLabel(0), "No images")
	assert.equal(imageCountLabel(1), "1 image")
	assert.equal(imageCountLabel(3), "3 images")
	assert.deepEqual(workOrderDefaults({ lot: "L1", process_name: "Dyeing", supplier: null }), { lot: "L1", process_name: "Dyeing" })
})

test("Link Work Order needs the saved lots and supplier and shows each match with its lot, process and status", () => {
	assert.equal(canLinkWorkOrder({ lots: ["L1"], supplier: "S1" }), true)
	assert.equal(canLinkWorkOrder({ lots: [], supplier: "S1" }), false)
	assert.equal(canLinkWorkOrder({ lots: ["L1"], supplier: "" }), false)
	assert.deepEqual(workOrderOption(["WO-1", "L1", "Dyeing", "Submitted"]), { name: "WO-1", label: "WO-1", description: "L1 · Dyeing · Submitted" })
	const page = readFileSync(new URL("../src/departments/fabric-bill/FabricBillPage.vue", import.meta.url), "utf8")
	assert.match(page, /doctype="YRP Work Order"[^>]*:allow-create="false"[^>]*:search-handler="searchWorkOrders"/)
})
