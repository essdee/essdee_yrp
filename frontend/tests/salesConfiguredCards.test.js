import assert from "node:assert/strict"
import test from "node:test"

import { setPortalGuardLoader } from "../src/departments/sales/portalGuardLoader.js"
import { getDepartmentEntries } from "../src/departments/search/departmentCards.js"
import { getReadableSections } from "../src/departments/workspace/workspaceSections.js"

const ADMIN = { user: { name: "Administrator" } }
const all = { sales: { sections: { production_orders: { can_read: true } } } }
const sections = [{ label: "Sales", cards: ["sales:production_orders", "sales:orders", "sales:fabric_bills", "sales:relay"] }]

async function withPartner(installed, permitted, run) {
	globalThis.window = { frappe: { boot: { partner_installed: installed } } }
	setPortalGuardLoader(async () => ({ getPermittedPortalCardKeys: async () => new Set(permitted) }))
	try {
		return await run()
	} finally {
		delete globalThis.window
		setPortalGuardLoader(null)
	}
}

const keys = async () => (await getReadableSections(sections, all, ADMIN)).flatMap((section) => section.items.map((item) => item.key))

test("a customised Sales layout shows only the partner cards the partner policy grants", async () => {
	assert.deepEqual(await withPartner(true, ["orders", "relay"], keys), ["sales:production_orders", "sales:orders", "sales:relay"])
	assert.deepEqual(await withPartner(true, [], keys), ["sales:production_orders"])
	assert.deepEqual(await withPartner(false, ["orders"], keys), ["sales:production_orders"])
})

test("the /web search offers permitted partner cards but not external links", async () => {
	const entries = await withPartner(true, ["orders", "relay"], () => getDepartmentEntries(all, { boot: ADMIN, lock: null }))
	const found = entries.filter((entry) => entry.department.key === "sales" && entry.kind === "card").map((entry) => entry.item.key)
	assert.deepEqual(found, ["production_orders", "orders"])
})
