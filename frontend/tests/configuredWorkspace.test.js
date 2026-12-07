import assert from "node:assert/strict"
import test from "node:test"

import { Vue, findNodes, loadComponent, mountComponent } from "../../scripts/helpers/vue_renderer.mjs"
import { getReadableSections, getWorkspaceView } from "../src/departments/workspace/workspaceSections.js"
import { getLockedDepartment } from "../src/router/departmentLock.js"

const read = { can_read: true }
const ADMIN = { user: { name: "Administrator" } }
const lock = getLockedDepartment({ ui_config: {
	meta: { render_mode: "Registered Experience", experience_key: "workspace", department_layout: "Floor Desk" },
	config: { experience_props: { workspace: { title: "Floor Desk", sections: [
		{ label: "Orders", cards: ["merch:lots", "planning:lots", "merch:production_orders"] },
		{ label: "Buying", cards: ["purchase:purchase_orders"] },
	] } } },
} })

test("workspace sections keep only the cards the owner department grants", async () => {
	const all = { merch: { sections: { lots: read } }, planning: { sections: { lots: read } }, purchase: { sections: {} } }
	const sections = await getReadableSections(lock.sections, all, ADMIN)
	assert.deepEqual(sections.map((section) => section.label), ["Orders"])
	assert.deepEqual(sections[0].items.map((item) => [item.key, item.label, item.to]), [
		["merch:lots", "Lot", "/merch/lots"],
		["planning:lots", "Lot", "/planning/lots"],
	])
})

test("workspace sections drop cards whose list the user cannot read", async () => {
	const all = { merch: { sections: { lots: read } }, planning: { sections: { lots: read } }, purchase: { sections: { purchase_orders: read } } }
	const clerk = { user: { name: "clerk@example.com", can_read: ["Purchase Order"] } }
	const sections = await getReadableSections(lock.sections, all, clerk)
	assert.deepEqual(sections.map((section) => [section.label, section.items.map((item) => item.key)]), [["Buying", ["purchase:purchase_orders"]]])
})

test("the launcher draws one titled grid per section", async () => {
	const stub = (type) => (props) => Vue.h(type, props)
	const component = loadComponent(new URL("../src/components/common/WorkspaceLauncher.vue", import.meta.url).pathname, {
		"primevue/skeleton": stub("skeleton"),
		"vue-router": { RouterLink: stub("router-link") },
		"../../router/departmentLock.js": { isWorkspaceInLayout: () => true },
		"../../router/listPermission.js": { canOpenList: () => true },
		"../navigation/InlinePageNavigation.vue": stub("navigation"),
		"./WorkspaceSearch.vue": stub("workspace-search"),
		"../navigation/moduleSidebar.js": await import("../src/components/navigation/moduleSidebar.js"),
	})
	const sections = [
		{ label: "Orders", items: [{ key: "merch:lots", label: "Lot · Merch", to: "/merch/lots" }, { key: "planning:lots", label: "Lot · Planning", to: "/planning/lots" }] },
		{ label: "Buying", items: [{ key: "purchase:purchase_orders", label: "Purchase Orders · Purchase", to: "/purchase/purchase-orders" }] },
	]
	const root = mountComponent({ render: () => Vue.h(component, { title: "Floor Desk", sections }) }, {})
	const headings = findNodes(root, (node) => node.type === "h2").map((node) => node.text.trim())
	assert.deepEqual(headings, ["Orders", "Buying"])
	assert.deepEqual(findNodes(root, (node) => node.type === "router-link").map((node) => node.props.to), ["/merch/lots", "/planning/lots", "/purchase/purchase-orders"])
	const search = findNodes(root, (node) => node.type === "workspace-search")[0]
	assert.deepEqual(search.props.cards.map((card) => [card.key, card.group]), [["merch:lots", "Orders"], ["planning:lots", "Orders"], ["purchase:purchase_orders", "Buying"]])
})

test("an overridden department landing keeps the common search: picking a card shows only it, and reports open through the department's Reports card", async () => {
	const stub = (type) => (props) => Vue.h(type, props)
	const component = loadComponent(new URL("../src/components/common/WorkspaceLauncher.vue", import.meta.url).pathname, {
		"primevue/skeleton": stub("skeleton"),
		"vue-router": { RouterLink: stub("router-link") },
		"../../router/departmentLock.js": { isWorkspaceInLayout: () => true },
		"../../router/listPermission.js": { canOpenList: () => true },
		"../navigation/InlinePageNavigation.vue": stub("navigation"),
		"./WorkspaceSearch.vue": stub("workspace-search"),
		"../navigation/moduleSidebar.js": await import("../src/components/navigation/moduleSidebar.js"),
	})
	const sections = [
		{ label: "Orders", items: [{ key: "merch:lots", label: "Lot", to: "/merch/lots" }, { key: "merch:bulk_work_orders", label: "Bulk Work Orders", to: "/merch/bulk-work-orders" }] },
		{ label: "Reports", items: [{ key: "merch:reports", label: "Reports", to: "/merch/reports" }] },
	]
	const reports = [{ value: "stock-balance", label: "Stock Balance" }]
	const root = mountComponent({ render: () => Vue.h(component, { title: "Merch", sections, reports, reportsCardKey: "merch:reports" }) }, {})
	const links = () => findNodes(root, (node) => node.type === "router-link").map((node) => node.props.to)
	const search = () => findNodes(root, (node) => node.type === "workspace-search")[0]
	try {
		assert.deepEqual(search().props.reports, reports)
		assert.equal(search().props["reports-to"], "/merch/reports")
		search().props.onSelectCard("merch:bulk_work_orders")
		await Vue.nextTick()
		assert.deepEqual(links(), ["/merch/bulk-work-orders"])
		assert.equal(search().props.cards.length, 3)
		search().props.onSelectCard("")
		await Vue.nextTick()
		assert.equal(links().length, 3)
	} finally { root.__vue_app__.unmount() }
})

test("a configured department landing passes its department's reports to the search", async () => {
	const { readFileSync } = await import("node:fs")
	const source = readFileSync(new URL("../src/departments/workspace/ConfiguredWorkspace.vue", import.meta.url), "utf8")
	assert.match(source, /DEPARTMENT_CARD_SOURCES\[props\.departmentKey\]/)
	assert.match(source, /:reports="reports"/)
	assert.match(source, /:reports-card-key="departmentKey && `\$\{departmentKey\}:reports`"/)
})

test("an overridden department landing shows its saved sections; the workspace home shows the lock's", () => {
	const sections = [{ label: "Cutting", cards: ["planning:cutting_plans"] }, { label: "Sewing", cards: ["planning:sewing_plans", "merch:lots"] }]
	const boot = { ui_config: { department_workspaces: { planning: { layout: "Production Planner", sections } } } }
	assert.deepEqual(getWorkspaceView("planning", null, boot), { title: "Planning", sections })
	assert.deepEqual(getWorkspaceView("", lock, boot), { title: "Floor Desk", sections: lock.sections })
	assert.deepEqual(getWorkspaceView("merch", null, boot), { title: "Workspace", sections: [] })
})

test("every department landing switches to the saved sections when its layout is overridden", async () => {
	const { readFileSync } = await import("node:fs")
	const { departments } = await import("../src/departments/registry.js")
	const registry = readFileSync(new URL("../src/departments/registry.js", import.meta.url), "utf8")
	assert.deepEqual([...registry.matchAll(/component: landing\("([a-z-]+)"/g)].map((match) => match[1]), departments.map((department) => department.key))
	assert.match(registry, /getDepartmentWorkspace\(key\) \? configuredLanding\(key\)/)
	assert.match(registry, /import\("\.\/workspace\/ConfiguredWorkspace\.vue"\)\.then\(\(module\) => \(\{[^}]*h\(module\.default, \{ departmentKey: key \}\)/)
})

test("a configured landing reads its department from the bound key, not the route, so the module sidebar resolves it on section pages", async () => {
	const { readFileSync } = await import("node:fs")
	const source = readFileSync(new URL("../src/departments/workspace/ConfiguredWorkspace.vue", import.meta.url), "utf8")
	assert.match(source, /getWorkspaceView\(props\.departmentKey\)/)
	assert.doesNotMatch(source, /useRoute/)
})
