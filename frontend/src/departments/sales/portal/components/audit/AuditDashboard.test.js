// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia, setActivePinia } from "pinia"
import { useBootStore } from "@/stores/boot"
import { workspaces } from "@/config/workspaces"
import { getVisibleTabs } from "@/config/workspaces/tabs"
import AuditDashboard from "./AuditDashboard.vue"

vi.mock("./InventoryAuditDashboard.vue", () => ({ default: { render: () => h("div", { "data-inventory-stub": "" }) } }))
vi.mock("./ProcessAuditDashboard.vue", () => ({ default: { render: () => h("div", { "data-process-stub": "" }) } }))

const audit = workspaces.find((workspace) => workspace.key === "audit")
let pinia, app, container
/** The boot payload of a user: their policy keys and whether they read process audits. */
function boot(policy, readsProcessAudits) {
	const store = useBootStore()
	store.policy = policy
	store.permissions = readsProcessAudits ? { "EYP Process Audit": { read: true } } : {}
}
async function render() {
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(AuditDashboard).use(pinia)
	app.mount(container)
	await nextTick()
}

beforeEach(() => {
	pinia = createPinia()
	setActivePinia(pinia)
})
afterEach(() => {
	app?.unmount()
	container?.remove()
	app = container = null
})

describe("Audit > Dashboard tab", () => {
	it("is the default tab for everyone on the page; the Process tab has no dashboard header", () => {
		boot(["pages.audit"], true)
		const tabs = getVisibleTabs(audit)
		expect(tabs.map((tab) => tab.key)).toEqual(["dashboard", "process"])
		expect(tabs[0].default).toBe(true)
		expect(tabs[1].header).toBeUndefined()
	})

	it("shows the inventory then the IAD dashboard to a user with both", async () => {
		boot(["pages.audit", "components.auditDashboard.view"], true)
		await render()
		expect([...container.querySelectorAll("[data-inventory-stub], [data-process-stub]")].map((node) => Object.keys(node.dataset)[0])).toEqual(["inventoryStub", "processStub"])
	})

	it("hides the inventory section from a role without auditDashboard.view (YRP Staff, Managing Director)", async () => {
		boot(["pages.audit"], true)
		await render()
		expect(container.querySelector("[data-audit-dashboard-inventory]")).toBeNull()
		expect(container.querySelector("[data-process-stub]")).not.toBeNull()
	})

	it("hides the IAD section from a user who does not read process audits (Sales Manager)", async () => {
		boot(["pages.audit", "components.auditDashboard.view"], false)
		await render()
		expect(container.querySelector("[data-inventory-stub]")).not.toBeNull()
		expect(container.querySelector("[data-process-stub]")).toBeNull()
	})
})
