import assert from "node:assert/strict"
import { resolve } from "node:path"
import test from "node:test"
import { fileURLToPath } from "node:url"

import { Vue, findNodes, loadComponent, mountComponent } from "../../scripts/helpers/vue_renderer.mjs"
import { setPortalCardsLoader, setPortalGuardLoader } from "../src/departments/sales/portalGuardLoader.js"
import { getDepartmentEntries, getSalesPartnerEntries } from "../src/departments/search/departmentCards.js"
import * as departmentSearch from "../src/departments/search/departmentSearch.js"
import {
	canReadPlanningDashboard,
	getReadableSections,
	getRequiredCapabilityKeys,
	hasNativeSalesSectionCards,
	isSalesOnlySections,
	resetWorkspaceCapabilitiesCacheForTests,
} from "../src/departments/workspace/workspaceSections.js"

const ADMIN = { user: { name: "Administrator" } }
const all = { sales: { sections: { production_orders: { can_read: true } } } }
const sections = [{ label: "Sales", cards: ["sales:production_orders", "sales:orders", "sales:fabric_bills", "sales:relay"] }]
const nonPartnerSections = [{ label: "Sales", cards: ["sales:production_orders"] }]
const rootPath = fileURLToPath(new URL("../../", import.meta.url))
const tick = async () => { await new Promise((done) => setImmediate(done)); await Vue.nextTick() }

async function withPartner(installed, permitted, run) {
	let loaderCalls = 0
	globalThis.window = {
		frappe: { boot: { partner_installed: installed } },
		addEventListener() {},
		removeEventListener() {},
	}
	setPortalCardsLoader(async () => {
		loaderCalls += 1
		return { getPermittedPortalCardKeys: async () => new Set(permitted) }
	})
	setPortalGuardLoader(null)
	try {
		return await run(() => loaderCalls)
	} finally {
		delete globalThis.window
		setPortalCardsLoader(null)
		setPortalGuardLoader(null)
	}
}

const keys = async (list = sections) => (await getReadableSections(list, all, ADMIN)).flatMap((section) => section.items.map((item) => item.key))

test("a customised Sales layout shows only the partner cards the partner policy grants", async () => {
	assert.deepEqual(await withPartner(true, ["orders", "relay"], () => keys()), ["sales:production_orders", "sales:orders", "sales:relay"])
	assert.deepEqual(await withPartner(true, [], () => keys()), ["sales:production_orders"])
	assert.deepEqual(await withPartner(false, ["orders"], () => keys()), ["sales:production_orders"])
})

test("a customised layout without partner cards never loads partner card permissions", async () => {
	const result = await withPartner(true, ["orders"], async (getCalls) => {
		const found = await keys(nonPartnerSections)
		return { found, calls: getCalls() }
	})
	assert.deepEqual(result, { found: ["sales:production_orders"], calls: 0 })
})

test("the /web search skips partner permissions on initial load and loads only permitted partner cards when the user searches", async () => {
	const entries = await withPartner(true, ["orders", "relay"], async (getCalls) => {
		const initial = await getDepartmentEntries(all, { boot: ADMIN, lock: null, includePartner: false })
		assert.equal(getCalls(), 0, "initial home load must not call partner card loader")
		const partner = await getSalesPartnerEntries({ boot: ADMIN, lock: null })
		assert.equal(getCalls(), 1, "searching loads partner card permissions once")
		return [...initial, ...partner]
	})
	const found = entries.filter((entry) => entry.department.key === "sales" && entry.kind === "card").map((entry) => entry.item.key)
	assert.deepEqual(found, ["production_orders", "orders"])
})

test("DepartmentSearch does not load partner cards on mount, then finds only permitted Sales cards on typing", async (t) => {
	globalThis.document = { getElementById: () => ({ focus() {} }) }
	t.after(() => { delete globalThis.document })
	const InputText = (props) => Vue.h("input", props)
	const RouterLink = (props, { slots }) => Vue.h("a", props, slots.default?.())

	await withPartner(true, ["orders", "packing_slips"], async (getCalls) => {
		const component = loadComponent(resolve(rootPath, "frontend/src/departments/search/DepartmentSearch.vue"), {
			"primevue/inputtext": InputText,
			"vue-router": { RouterLink, useRouter: () => ({ push() {} }) },
			"../../api/departmentSearch.js": { getDepartmentCapabilities: async () => all },
			"./departmentCards.js": {
				getDepartmentEntries: (payload, opts) => getDepartmentEntries(payload, { boot: ADMIN, lock: null, ...opts }),
				getSalesPartnerEntries: () => getSalesPartnerEntries({ boot: ADMIN, lock: null }),
			},
			"./departmentSearch.js": departmentSearch,
		})
		const root = mountComponent(component, {})
		try {
			await tick()
			assert.equal(getCalls(), 0, "mounting DepartmentSearch on /web home must not load partner code")

			const input = findNodes(root, (node) => node.type === "input")[0]
			input.props["onUpdate:modelValue"]("packing")
			await tick()
			await tick()
			assert.equal(getCalls(), 1, "typing into search loads partner cards")
			const labels = findNodes(root, (node) => node.type === "a").map((a) => a.props.to)
			assert.deepEqual(labels, ["/sales/packing-slips"])

			input.props["onUpdate:modelValue"]("fabric")
			await tick()
			const unpermitted = findNodes(root, (node) => node.type === "a")
			assert.equal(unpermitted.length, 0, "unpermitted partner card must not appear in search")
		} finally {
			root.__vue_app__.unmount()
		}
	})
})

test("Sales-only ConfiguredWorkspace uses getSalesCapabilities (or no API for partner-only) instead of getDepartmentCapabilities", async () => {
	assert.equal(isSalesOnlySections(sections), true)
	assert.equal(hasNativeSalesSectionCards(sections), true)
	assert.equal(isSalesOnlySections([{ label: "Partner", cards: ["sales:orders", "sales:packing_slips"] }]), true)
	assert.equal(hasNativeSalesSectionCards([{ label: "Partner", cards: ["sales:orders", "sales:packing_slips"] }]), false)
	assert.equal(isSalesOnlySections([{ label: "Mix", cards: ["sales:orders", "merch:lots"] }]), false)
	assert.deepEqual(
		getRequiredCapabilityKeys([{ label: "Sales", cards: ["sales:production_orders", "planning:dashboard", "sales:orders"] }], "sales"),
		["sales", "planning_dashboard"],
	)
	assert.deepEqual(
		getRequiredCapabilityKeys([{ label: "Planning", cards: ["planning:reports"] }], ""),
		["planning", "cutting_reports", "sewing", "finishing"],
	)

	const stub = (name) => (props, { slots }) => Vue.h(name, props, slots?.default?.())
	const runCase = async (caseSections, expectedKeys, { boot = ADMIN, mountCount = 1 } = {}) => {
		resetWorkspaceCapabilitiesCacheForTests()
		let deptCapsCalls = 0
		let deptCapsArgs = null
		let salesCapsCalls = 0
		await withPartner(true, ["orders"], async () => {
			const component = loadComponent(resolve(rootPath, "frontend/src/departments/workspace/ConfiguredWorkspace.vue"), {
				"../../api/departmentSearch.js": {
					getDepartmentCapabilities: async (keys) => {
						deptCapsCalls += 1
						deptCapsArgs = keys
						return { sales: all.sales, merch: { sections: { lots: { can_read: true } } } }
					},
				},
				"../../api/sales.js": {
					getSalesCapabilities: async () => {
						salesCapsCalls += 1
						return all.sales
					},
				},
				"../../components/DepartmentPage.vue": stub("dept-page"),
				"../../components/common/WorkspaceLauncher.vue": stub("launcher"),
				"../../components/common/WorkspaceLoadError.vue": stub("load-error"),
				"../sales/salesCards.js": await import("../src/departments/sales/salesCards.js"),
				"./workspaceSections.js": {
					...(await import("../src/departments/workspace/workspaceSections.js")),
					getWorkspaceView: () => ({ title: "Sales", sections: caseSections }),
					getReadableSections: (list, payload) => getReadableSections(list, payload, boot),
				},
			})
			for (let i = 0; i < mountCount; i += 1) {
				const root = mountComponent(component, { departmentKey: "sales" })
				try {
					await tick()
					await tick()
					await tick()
					const launcher = findNodes(root, (node) => node.type === "launcher")[0]
					const shown = (launcher.props.sections || []).flatMap((section) => section.items.map((item) => item.key))
					assert.deepEqual(shown, expectedKeys)
				} finally {
					root.__vue_app__.unmount()
				}
			}
		})
		return { deptCapsCalls, deptCapsArgs, salesCapsCalls }
	}

	assert.deepEqual(await runCase(sections, ["sales:production_orders", "sales:orders"]), { deptCapsCalls: 0, deptCapsArgs: null, salesCapsCalls: 1 })
	assert.deepEqual(await runCase([{ label: "Partner", cards: ["sales:orders", "sales:fabric_bills"] }], ["sales:orders"]), { deptCapsCalls: 0, deptCapsArgs: null, salesCapsCalls: 0 })
	assert.deepEqual(await runCase([{ label: "Mix", cards: ["sales:orders", "merch:lots"] }], ["sales:orders", "merch:lots"]), { deptCapsCalls: 1, deptCapsArgs: ["sales", "merch"], salesCapsCalls: 0 })

	// Production Sales override (sales:* + planning:dashboard): uses getSalesCapabilities once (never get_department_capabilities)
	// and deduplicates across landing -> ModuleSidebar mounts within the same session.
	const salesWithDashboard = [{ label: "Sales", cards: ["sales:production_orders", "planning:dashboard", "sales:orders"] }]
	assert.deepEqual(
		await runCase(salesWithDashboard, ["sales:production_orders", "planning:dashboard", "sales:orders"], { boot: ADMIN, mountCount: 2 }),
		{ deptCapsCalls: 0, deptCapsArgs: null, salesCapsCalls: 1 },
	)
	const limitedUser = { user: { name: "sales@example.com", can_read: ["YRP Production Order"] } }
	assert.equal(canReadPlanningDashboard(limitedUser), false)
	assert.equal(canReadPlanningDashboard({ user: { name: "mgr@example.com", can_read: ["SD YRP Lot", "YRP Production Order", "YRP Work Order", "SD YRP Finishing Plan"] } }), true)
	assert.deepEqual(
		await runCase(salesWithDashboard, ["sales:production_orders", "sales:orders"], { boot: limitedUser }),
		{ deptCapsCalls: 0, deptCapsArgs: null, salesCapsCalls: 1 },
	)
	// Cross-department configured workspace also sends get_department_capabilities only once across repeated mounts
	assert.deepEqual(
		await runCase([{ label: "Mix", cards: ["sales:orders", "merch:lots"] }], ["sales:orders", "merch:lots"], { mountCount: 2 }),
		{ deptCapsCalls: 1, deptCapsArgs: ["sales", "merch"], salesCapsCalls: 0 },
	)
	resetWorkspaceCapabilitiesCacheForTests()
})
