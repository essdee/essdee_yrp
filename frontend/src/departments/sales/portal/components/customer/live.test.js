// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick, reactive } from "vue"
import { createPinia, setActivePinia } from "pinia"
import { useBootStore } from "@/stores/boot"
import { useSessionStore } from "@/stores/session"
import CustomerName from "./CustomerName.vue"
import { fetchCustomerSummary, clearCustomerSummaries } from "./summary"
import { RELOAD_DELAY_MS, clearCustomerStatuses, useCustomerStatus } from "./status"
import { invalidateCustomerData, listenForCustomerChanges, useCustomerLiveUpdates } from "./live"
import { call } from "@/api/client"
vi.mock("@/api/client", () => ({ call: vi.fn() }))
const socket = vi.hoisted(() => ({ connected: false, on: vi.fn(), off: vi.fn(), emit: vi.fn() }))
vi.mock("@/realtime/socket", () => ({ acquireSocket: () => socket, releaseSocket: vi.fn() }))
vi.mock("./CustomerCard.vue", () => ({ default: { render: () => null } }))
let app, pinia
const flush = async () => { await new Promise((resolve) => setTimeout(resolve)); await nextTick() }
beforeEach(() => {
	clearCustomerSummaries(); clearCustomerStatuses(); vi.clearAllMocks()
	pinia = createPinia(); setActivePinia(pinia)
	Object.assign(useBootStore(), { user: "USER-A", permissions: { Customer: { read: true } } })
	call.mockImplementation(async (method) => method.endsWith("statuses") ? { statuses: [{ key: "sd-clear" }], customers: { B: [0, 0] } } : { status: { credit: { key: "sd-stop" } } })
})
afterEach(() => { app?.unmount(); document.body.innerHTML = "" })
it("discards a delayed customer response after row identity or session changes", async () => {
	let resolve
	call.mockImplementation((method) => method.endsWith("summary") ? new Promise((done) => { resolve = done }) : Promise.resolve({}))
	const props = reactive({ customer: "A" })
	app = createApp({ render: () => h(CustomerName, props) }).use(pinia)
	const root = document.createElement("div"); document.body.append(root); app.mount(root)
	const state = app._instance.subTree.component.setupState
	const loading = state.load()
	props.customer = "B"; await nextTick()
	resolve({ customer: "A", status: { credit: { key: "sd-stop" } } }); await loading
	expect(state.summary).toBe(null)
	expect(state.status).toBe(null)
	const second = state.load()
	useSessionStore().signIn({ user: "USER-B", csrf_token: "test" }); await nextTick()
	resolve({ customer: "B", status: { credit: { key: "sd-stop" } } }); await second
	expect(state.summary).toBe(null)
})
it("invalidates cached summaries on relevant socket events and reconnect, with listener cleanup", async () => {
	const listeners = {}
	socket.on.mockImplementation((event, handler) => { listeners[event] = handler })
	const stop = listenForCustomerChanges(socket)
	await fetchCustomerSummary("B", "USER-A"); await fetchCustomerSummary("B", "USER-A")
	expect(call).toHaveBeenCalledTimes(1)
	listeners.list_update({ doctype: "Unrelated" }); await fetchCustomerSummary("B", "USER-A")
	expect(call).toHaveBeenCalledTimes(1)
	listeners.connect(); await fetchCustomerSummary("B", "USER-A")
	expect(call).toHaveBeenCalledTimes(1)
	for (const invoke of [() => listeners.list_update({ doctype: "Payment Entry" }), () => listeners.partner_customer_update({}), listeners.connect, invalidateCustomerData]) {
		invoke(); await fetchCustomerSummary("B", "USER-A")
	}
	expect(call).toHaveBeenCalledTimes(5)
	stop(); expect(socket.off).toHaveBeenCalledWith("partner_customer_update", expect.any(Function))
})
it("loads every status once for all names on screen, and once after a burst of status updates", async () => {
	vi.useFakeTimers()
	const listeners = {}
	socket.on.mockImplementation((event, handler) => { listeners[event] = handler })
	app = createApp({ setup() { useCustomerStatus("A"); useCustomerStatus("B"); useCustomerStatus("C"); return () => null } }).use(pinia)
	app.mount(document.createElement("div")); await vi.runAllTimersAsync()
	const statuses = () => call.mock.calls.filter(([method]) => method.endsWith("statuses"))
	expect(statuses()).toHaveLength(1)
	expect(statuses()[0][1]).toEqual({})
	const stop = listenForCustomerChanges(socket)
	listeners.list_update({ doctype: "Sales Invoice" })
	for (let index = 0; index < 50; index += 1) listeners.partner_customer_update({})
	await vi.advanceTimersByTimeAsync(RELOAD_DELAY_MS); await nextTick()
	expect(statuses()).toHaveLength(2)
	stop(); vi.useRealTimers()
})
it("session changes clear summaries and refresh mounted status consumers", async () => {
	app = createApp({ setup() { useCustomerLiveUpdates(); useCustomerStatus("B"); return () => null } }).use(pinia)
	app.mount(document.createElement("div")); await flush()
	await fetchCustomerSummary("B", "USER-A")
	useSessionStore().signIn({ user: "USER-A", csrf_token: "new" }); await flush()
	await fetchCustomerSummary("B", "USER-A")
	expect(call.mock.calls.filter(([method]) => method.endsWith("summary"))).toHaveLength(2)
	expect(call.mock.calls.filter(([method]) => method.endsWith("statuses"))).toHaveLength(2)
})

it("expires cached summaries on the next read without polling", async () => {
	const now = vi.spyOn(Date, "now").mockReturnValue(1_000)
	await fetchCustomerSummary("B", "USER-A")
	now.mockReturnValue(61_001)
	await fetchCustomerSummary("B", "USER-A")
	expect(call.mock.calls.filter(([method]) => method.endsWith("summary"))).toHaveLength(2)
	now.mockRestore()
})
