// @vitest-environment jsdom
/**
 * End-to-end frontend realtime tests for open audit pages.
 *
 * Unlike unit tests that mock `useDoctypeUpdates`, this suite runs the real `socket.js` (`acquireSocket` /
 * `releaseSocket`) and real `useDoctypeUpdates.js` composable against an in-memory Socket.IO client mock.
 * It proves that emitting `audit_answer_updated`, `audit_location_updated`, `doc_update`, and `list_update`
 * events on the shared websocket immediately re-reads and updates open audit pages with NO manual reload
 * and NO polling.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { io } from "socket.io-client"
import { getInventoryDashboard, getLocationChecklist } from "@/api/audit"
import InventoryAuditDashboard from "@/components/audit/InventoryAuditDashboard.vue"
import InventoryAuditLocationPage from "./InventoryAuditLocationPage.vue"

function createFakeSocket() {
	const listeners = new Map()
	return {
		connected: true,
		emit: vi.fn(),
		disconnect: vi.fn(),
		on: vi.fn((event, handler) => {
			if (!listeners.has(event)) listeners.set(event, new Set())
			listeners.get(event).add(handler)
		}),
		off: vi.fn((event, handler) => {
			listeners.get(event)?.delete(handler)
		}),
		trigger(event, payload) {
			for (const handler of [...(listeners.get(event) ?? [])]) handler(payload)
		},
		listenerCount(event) {
			return listeners.get(event)?.size ?? 0
		},
	}
}

let fakeSocket
vi.mock("socket.io-client", () => ({ io: vi.fn(() => fakeSocket) }))
vi.mock("@/stores/boot", () => ({
	useBootStore: () => ({
		socket: { site: "yrp.local.site", port: 9000, use_port: false },
		user: { name: "zz-auditor@genie.test", email: "zz-auditor@genie.test", full_name: "ZZ Auditor" },
		roles: ["YRP Staff"],
		can: () => true,
	}),
}))
vi.mock("@/api/audit", () => ({
	getLocationChecklist: vi.fn(),
	getInventoryDashboard: vi.fn(),
	saveAnswer: vi.fn(),
	addAnswerProof: vi.fn(),
	addAuditComment: vi.fn(),
	editAuditComment: vi.fn(),
	deleteAuditComment: vi.fn(),
	deleteAnswerProof: vi.fn(),
	closeLocation: vi.fn(),
	reopenLocation: vi.fn(),
	downloadInventoryReport: vi.fn(),
	saveSampleCount: vi.fn(),
	deleteSampleCount: vi.fn(),
}))
vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))
vi.mock("vue-router", () => ({
	useRoute: () => ({ params: { name: "INV-AUD-2026-11", supplier: "SUP-NORTH" } }),
	useRouter: () => ({ push: vi.fn() }),
}))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: {
		props: ["open", "title"],
		setup: (props, { slots }) => () =>
			props.open === false ? null : h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()]),
	},
}))

const flush = async () => {
	for (let i = 0; i < 6; i++) await nextTick()
}

function makeChecklist(overrides = {}) {
	return {
		inventory_audit: "INV-AUD-2026-11",
		period: "November 2026",
		status: "Audit Started",
		supplier: "SUP-NORTH",
		supplier_name: "North Warehouse",
		location_status: "Open",
		can_work: true,
		can_reopen: false,
		assignees: [{ user: "zz-auditor@genie.test", full_name: "ZZ Auditor" }],
		levels: [
			{
				level: "L1",
				level_no: 1,
				level_name: "Declared",
				percent: 0,
				answered_count: 0,
				question_count: 1,
				questions: [
					{
						answer: "ANS-1",
						question: "Bin cards verified",
						description: "Verify bin cards",
						proof_mandatory: 0,
						status: "",
						updated_by: null,
						updated_by_name: null,
						updated_on: null,
						proofs: [],
						comments: [],
					},
				],
			},
		],
		missing: [{ answer: "ANS-1", question: "Bin cards verified", reason: "No status" }],
		sample_counts: [],
		...overrides,
	}
}

function makeDashboard(status = "Audit Started", score = 60) {
	const nov = { name: "INV-AUD-2026-11", month: "November", year: 2026, period: "November 2026", status }
	return {
		periods: [nov],
		current: { ...nov, locations_total: 1, locations_closed: status === "Audit Closed" ? 1 : 0 },
		previous: null,
		levels: [{ level_no: 1, level_name: "Declared" }],
		kpis: {
			average_score: score,
			previous_average_score: null,
			average_change: null,
			level_counts: [{ current_level: 1, count: 1 }],
			top_current_level: 1,
			declined: 0,
			improved: 0,
		},
		locations: [
			{
				supplier: "SUP-NORTH",
				supplier_name: "North Warehouse",
				auditors: ["ZZ Auditor"],
				percents: [score],
				current_level: 1,
				score,
				previous_score: null,
				change: null,
				rank: 1,
			},
		],
		change_l1_l2: [],
		observations: [],
		trend: { months: [nov], locations: [] },
	}
}

let app, container

beforeEach(() => {
	vi.useFakeTimers()
	fakeSocket = createFakeSocket()
})

afterEach(() => {
	app?.unmount()
	app = null
	container?.remove()
	container = null
	vi.useRealTimers()
	vi.clearAllMocks()
})

describe("Audit realtime end-to-end updates (no reload, no polling)", () => {
	it("updates an open InventoryAuditLocationPage live on audit_answer_updated, doc_update, and list_update", async () => {
		getLocationChecklist.mockResolvedValue(makeChecklist())
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(InventoryAuditLocationPage).use(createPinia())
		app.mount(container)
		await flush()

		// Websocket-only transport and doctype subscriptions wired by real socket.js + useDoctypeUpdates.
		expect(io).toHaveBeenCalledTimes(1)
		expect(io.mock.calls[0][1].transports).toEqual(["websocket"])
		expect(fakeSocket.emit).toHaveBeenCalledWith("doctype_subscribe", "EYP Inventory Audit")
		expect(fakeSocket.emit).toHaveBeenCalledWith("doctype_subscribe", "EYP Inventory Audit Sample Count")
		expect(getLocationChecklist).toHaveBeenCalledTimes(1)
		expect(container.querySelector("[data-audit-location-status]").textContent.trim()).toBe("Open")

		// No polling: advancing time without socket events triggers zero extra reads.
		vi.advanceTimersByTime(60_000)
		await flush()
		expect(getLocationChecklist).toHaveBeenCalledTimes(1)

		// 1) Peer saves an answer -> backend emits `audit_answer_updated` -> open page updates rendered DOM.
		const answeredChecklist = makeChecklist({
			location_status: "Closed",
			can_work: false,
			missing: [],
			levels: [
				{
					...makeChecklist().levels[0],
					percent: 100,
					answered_count: 1,
					questions: [{ ...makeChecklist().levels[0].questions[0], status: "Complete" }],
				},
			],
		})
		getLocationChecklist.mockResolvedValue(answeredChecklist)
		fakeSocket.trigger("audit_answer_updated", {
			inventory_audit: "INV-AUD-2026-11",
			supplier: "SUP-NORTH",
			answer: "ANS-1",
		})
		vi.advanceTimersByTime(300)
		await flush()
		expect(getLocationChecklist).toHaveBeenCalledTimes(2)
		expect(container.querySelector("[data-audit-location-status]").textContent.trim()).toBe("Closed")

		// 2) Comment arrives -> backend emits `doc_update` -> real `useDoctypeUpdates` reloads and renders it.
		const comment = {
			name: "CMT-LIVE-1",
			content: "Rack 2 bin cards verified live.",
			owner: "zz-peer@genie.test",
			owner_name: "ZZ Peer",
			creation: "2026-11-20 11:00:00",
		}
		const commentedChecklist = makeChecklist({
			levels: [
				{
					...makeChecklist().levels[0],
					questions: [{ ...makeChecklist().levels[0].questions[0], comments: [comment] }],
				},
			],
		})
		getLocationChecklist.mockResolvedValue(commentedChecklist)
		// Event for a different audit is ignored.
		fakeSocket.trigger("doc_update", { doctype: "EYP Inventory Audit", name: "INV-AUD-2026-10" })
		vi.advanceTimersByTime(500)
		await flush()
		expect(getLocationChecklist).toHaveBeenCalledTimes(2)

		fakeSocket.trigger("doc_update", { doctype: "EYP Inventory Audit", name: "INV-AUD-2026-11" })
		vi.advanceTimersByTime(350)
		await flush()
		expect(getLocationChecklist).toHaveBeenCalledTimes(3)
		expect(container.querySelector("[data-audit-comment='CMT-LIVE-1']").textContent).toContain(
			"Rack 2 bin cards verified live."
		)

		// 3) Sample count row changes -> backend emits `list_update` for EYP Inventory Audit Sample Count -> re-reads.
		fakeSocket.trigger("list_update", { doctype: "EYP Inventory Audit Sample Count", name: "SC-001" })
		vi.advanceTimersByTime(650)
		await flush()
		expect(getLocationChecklist).toHaveBeenCalledTimes(4)

		app.unmount()
		app = null
		expect(fakeSocket.emit).toHaveBeenCalledWith("doctype_unsubscribe", "EYP Inventory Audit")
		expect(fakeSocket.emit).toHaveBeenCalledWith("doctype_unsubscribe", "EYP Inventory Audit Sample Count")
		expect(fakeSocket.disconnect).toHaveBeenCalledTimes(1)
	})

	it("updates an open InventoryAuditDashboard live on list_update with no reload and no polling", async () => {
		getInventoryDashboard.mockResolvedValue(makeDashboard("Audit Started", 60))
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(InventoryAuditDashboard).use(createPinia())
		app.mount(container)
		await flush()

		expect(fakeSocket.emit).toHaveBeenCalledWith("doctype_subscribe", "EYP Inventory Audit")
		expect(getInventoryDashboard).toHaveBeenCalledTimes(1)
		expect(container.textContent).toContain("Audit Started")
		expect(container.querySelector('[data-audit-kpi="score"]').textContent).toContain("60%")

		// No polling while idle.
		vi.advanceTimersByTime(60_000)
		await flush()
		expect(getInventoryDashboard).toHaveBeenCalledTimes(1)

		// Backend emits `list_update` on EYP Inventory Audit -> real `useDoctypeUpdates` refreshes DOM live.
		getInventoryDashboard.mockResolvedValue(makeDashboard("Audit Closed", 92))
		fakeSocket.trigger("list_update", { doctype: "EYP Inventory Audit", name: "INV-AUD-2026-11" })
		vi.advanceTimersByTime(350)
		await flush()

		expect(getInventoryDashboard).toHaveBeenCalledTimes(2)
		expect(container.textContent).toContain("Audit Closed")
		expect(container.querySelector('[data-audit-kpi="score"]').textContent).toContain("92%")

		app.unmount()
		app = null
		expect(fakeSocket.emit).toHaveBeenCalledWith("doctype_unsubscribe", "EYP Inventory Audit")
		expect(fakeSocket.disconnect).toHaveBeenCalledTimes(1)
	})
})
