import assert from "node:assert/strict"
import { readFileSync } from "node:fs"
import test from "node:test"

import { CARD_CATALOGUE } from "../src/departments/cardCatalogue.js"
import { SALES_WORKSPACES } from "../src/departments/launcherCards.js"
import { departments, getWorkspacePaths } from "../src/departments/registry.js"
import { SALES_PORTAL_CARDS } from "../src/departments/sales/salesPortalViews.js"
import { getLockedDepartment, getLockedRedirect, isOutsideLayout } from "../src/router/departmentLock.js"
import { canOpenList, getListDoctype, getPermissionRedirect } from "../src/router/listPermission.js"

const serverCardIds = new Set(JSON.parse(readFileSync(new URL("../../essdee_yrp/web_workspace_cards.json", import.meta.url), "utf8")))

test("listPermission does not block /sales/fabric-bills while still guarding other departments' fabric-bills", () => {
	assert.equal(getListDoctype("/sales/fabric-bills"), null)
	assert.equal(canOpenList("/sales/fabric-bills", { user: { can_read: [] } }), true)
	assert.equal(getPermissionRedirect({ path: "/sales/fabric-bills", fullPath: "/sales/fabric-bills" }, { user: { can_read: [] } }), undefined)

	assert.equal(getListDoctype("/merch/fabric-bills"), "SD YRP Fabric Bill")
	assert.equal(getListDoctype("/purchase/fabric-bills"), "SD YRP Fabric Bill")
	assert.equal(getListDoctype("/fabric-store/fabric-bills"), "SD YRP Fabric Bill")
	assert.equal(canOpenList("/merch/fabric-bills", { user: { can_read: [] } }), false)
})

test("departmentLock allows all Sales portal routes and legacy aliases for a Sales layout", () => {
	const salesLayout = getLockedDepartment({
		ui_config: {
			meta: { render_mode: "Registered Experience", experience_key: "sales" },
			config: {},
		},
	})
	for (const path of [
		"/sales/orders",
		"/sales/orderedit/SO-1",
		"/sales/order-process",
		"/sales/packing-slips",
		"/sales/packing_slips",
		"/sales/edit-ps/PS-1",
		"/sales/edit-carton/PS-1",
		"/sales/stock",
		"/sales/scheme",
		"/sales/accounts",
		"/sales/analytics",
		"/sales/supplier",
		"/sales/agents",
		"/sales/agent",
		"/sales/return-goods",
		"/sales/return_goods",
		"/sales/sales-representative",
		"/sales/distributor-stock",
		"/sales/masters",
		"/sales/master",
		"/sales/item-price",
		"/sales/merchandiser",
		"/sales/fabric-bills",
		"/sales/audit",
		"/sales/whatsapp-dashboard",
		"/sales/access-denied",
	]) {
		assert.equal(isOutsideLayout(path, salesLayout), false, `${path} should be allowed`)
		assert.equal(getLockedRedirect({ path, fullPath: path, params: {} }, salesLayout), undefined, `${path} should not redirect`)
	}

	const ordersOnlyLayout = getLockedDepartment({
		ui_config: {
			meta: { render_mode: "Registered Experience", experience_key: "sales" },
			config: { experience_props: { workspaces: ["orders", "order_process"] } },
		},
	})
	assert.equal(isOutsideLayout("/sales/orders", ordersOnlyLayout), false)
	assert.equal(isOutsideLayout("/sales/order-process", ordersOnlyLayout), false)
	assert.equal(isOutsideLayout("/sales/access-denied", ordersOnlyLayout), false)
	assert.equal(isOutsideLayout("/sales/audit", ordersOnlyLayout), true)
})

test("every Sales launcher card (native + partner) is registered in registry.js, CARD_CATALOGUE, and web_workspace_cards.json", () => {
	const salesDept = departments.find((d) => d.key === "sales")
	const owned = getWorkspacePaths(salesDept)
	assert.equal(SALES_WORKSPACES.length, 3 + SALES_PORTAL_CARDS.length)

	for (const card of SALES_WORKSPACES) {
		const id = `sales:${card.key}`
		assert.ok(serverCardIds.has(id), `${id} missing from web_workspace_cards.json`)
		assert.ok(CARD_CATALOGUE.some((entry) => entry.id === id), `${id} missing from CARD_CATALOGUE`)
		assert.ok(owned[card.key]?.includes(card.to), `${id} (${card.to}) not owned in departments[sales].sections`)
	}
})
