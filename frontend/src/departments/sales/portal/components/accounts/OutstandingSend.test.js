// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { useToastStore } from "@/stores/toast"
import OutstandingSendSheet from "./OutstandingSendSheet.vue"
import OutstandingSendBar from "./OutstandingSendBar.vue"
import {
	getOutstandingSendJob,
	getOutstandingSendPreview,
	getOutstandingSendTemplates,
	queueOutstandingSends,
} from "@/api/accounts"

vi.mock("@/api/accounts", () => ({
	getOutstandingSendTemplates: vi.fn(),
	getOutstandingSendPreview: vi.fn(),
	queueOutstandingSends: vi.fn(),
	getOutstandingSendJob: vi.fn(),
}))
const socket = { on: vi.fn(), off: vi.fn() }
vi.mock("@/realtime/socket", () => ({ acquireSocket: () => socket, releaseSocket: vi.fn() }))
vi.mock("@/stores/boot", () => ({ useBootStore: () => ({ socket: {} }) }))

const DOCUMENT = "Customer Outstanding - 90 days"
const REMINDER = "Customer Outstanding - Reminder"
const VIDEO = "Customer Outstanding - Video"
const TEMPLATES = [
	{ action: VIDEO, title: "Video", template: "collection_video", pdf: null, error: "Template collection_video has a video header" },
	{ action: DOCUMENT, title: "90 days", template: "collection_doc", pdf: "header", error: null },
	{ action: REMINDER, title: "Reminder", template: "collection_reminder", pdf: "after", error: null },
]
const PREVIEW = {
	customer: "CUST-A",
	customer_name: "Alpha Traders",
	action: DOCUMENT,
	pdf: "header",
	text: "Dear Alpha Traders, please find your outstanding statement.",
	file_name: "CUST-A_Outstanding.pdf",
	numbers: [
		{ contact: "Contact A1", contact_name: "Ravi", number: "+919800000001" },
		{ contact: "Contact A2", contact_name: "Kumar", number: "+919800000002" },
	],
}
let app
let pinia
const flush = async () => {
	for (let index = 0; index < 4; index += 1) {
		await new Promise((resolve) => setTimeout(resolve))
		await nextTick()
	}
}
async function mount(component, props) {
	const root = document.createElement("div")
	document.body.append(root)
	pinia = createPinia()
	app = createApp({ render: () => h(component, props) }).use(pinia)
	app.mount(root)
	await flush()
	return document.body
}
const find = (selector) => document.body.querySelector(selector)
const findAll = (selector) => [...document.body.querySelectorAll(selector)]

beforeEach(() => {
	vi.clearAllMocks()
	getOutstandingSendTemplates.mockResolvedValue(TEMPLATES)
})
afterEach(() => {
	app?.unmount()
	document.body.innerHTML = ""
	vi.useRealTimers()
})

const singleJob = (status, sends = [], extra = {}) => ({
	job: "S1",
	action: DOCUMENT,
	status,
	done: status === "done" ? 1 : 0,
	total: 1,
	results: status === "done" ? [{ customer: "CUST-A", customer_name: "Alpha Traders", status: "failed", numbers: [], sends, error: null, ...extra }] : [],
})

it("previews the customer's numbers and message, then queues the send to the ticked numbers", async () => {
	getOutstandingSendPreview.mockResolvedValue(PREVIEW)
	queueOutstandingSends.mockResolvedValue(singleJob("queued"))
	getOutstandingSendJob.mockResolvedValue(singleJob("done", [{ contact: "Contact A2", number: "+919800000002", status: "failed", error: "Hub refused" }]))
	await mount(OutstandingSendSheet, { open: true, row: { customer: "CUST-A" } })
	expect(getOutstandingSendPreview).toHaveBeenCalledWith("CUST-A", DOCUMENT)
	expect(find("[data-send-customer]").textContent).toContain("Alpha Traders")
	expect(find("[data-send-message]").textContent).toContain("please find your outstanding statement")
	expect(find("[data-send-file]").textContent).toContain("CUST-A_Outstanding.pdf")
	const boxes = findAll("[data-send-number] input")
	expect(boxes.map((box) => box.checked)).toEqual([true, true])
	boxes[0].click()
	await nextTick()
	find("[data-send-submit]").click()
	await flush()
	const [customers, action, key, numbers] = queueOutstandingSends.mock.calls[0]
	expect([customers, action, numbers]).toEqual([["CUST-A"], DOCUMENT, ["+919800000002"]])
	expect(key).toMatch(/^[A-Za-z0-9_-]{8,80}$/)
	expect(useToastStore(pinia).toasts.map((toast) => toast.title)).toContain("Sending on WhatsApp in the background")
	expect(getOutstandingSendJob).toHaveBeenCalledWith("S1")
	const result = find('[data-send-result="+919800000002"]')
	expect(result.textContent).toContain("Failed")
	expect(result.textContent).toContain("Hub refused")
})

it("lets the user close the sheet while the send runs in the background", async () => {
	getOutstandingSendPreview.mockResolvedValue(PREVIEW)
	queueOutstandingSends.mockResolvedValue(singleJob("queued"))
	getOutstandingSendJob.mockResolvedValue(singleJob("running"))
	const onUpdate = vi.fn()
	await mount(OutstandingSendSheet, { open: true, row: { customer: "CUST-A" }, "onUpdate:open": onUpdate })
	find("[data-send-submit]").click()
	await flush()
	expect(find("[data-send-submit]")).toBeNull()
	expect(find("[data-send-pending]").textContent).toContain("Sending in the background")
	expect(findAll("[data-send-number] input").every((box) => box.disabled)).toBe(true)
	find("[data-send-close]").click()
	await flush()
	expect(onUpdate).toHaveBeenCalledWith(false)
})

it("shows each number's result from realtime progress", async () => {
	getOutstandingSendPreview.mockResolvedValue(PREVIEW)
	queueOutstandingSends.mockResolvedValue(singleJob("queued"))
	getOutstandingSendJob.mockResolvedValue(singleJob("running"))
	await mount(OutstandingSendSheet, { open: true, row: { customer: "CUST-A" } })
	find("[data-send-submit]").click()
	await flush()
	expect(socket.on).toHaveBeenCalledWith("outstanding_send_progress", expect.any(Function))
	const onProgress = socket.on.mock.calls.find(([event]) => event === "outstanding_send_progress")[1]
	onProgress(
		singleJob("done", [
			{ contact: "Contact A1", number: "+919800000001", status: "sent", error: null },
			{ contact: "Contact A2", number: "+919800000002", status: "sent", error: null },
		]),
	)
	await flush()
	expect(find("[data-send-pending]")).toBeNull()
	expect(find('[data-send-result="+919800000001"]').textContent).toContain("Sent")
	expect(find('[data-send-result="+919800000002"]').textContent).toContain("Sent")
})

it("shows the job's error when the customer's send failed before any number", async () => {
	getOutstandingSendPreview.mockResolvedValue(PREVIEW)
	queueOutstandingSends.mockResolvedValue(singleJob("queued"))
	getOutstandingSendJob.mockResolvedValue(singleJob("done", [], { error: "No ledger access" }))
	await mount(OutstandingSendSheet, { open: true, row: { customer: "CUST-A" } })
	find("[data-send-submit]").click()
	await flush()
	expect(find("[data-send-error]").textContent).toContain("No ledger access")
})

it("shows the server's refusal of the send in the sheet", async () => {
	getOutstandingSendPreview.mockResolvedValue(PREVIEW)
	queueOutstandingSends.mockRejectedValue(new Error("Choose a WhatsApp template"))
	await mount(OutstandingSendSheet, { open: true, row: { customer: "CUST-A" } })
	find("[data-send-submit]").click()
	await flush()
	expect(find("[data-send-error]").textContent).toContain("Choose a WhatsApp template")
	expect(find("[data-send-submit]").disabled).toBe(false)
})

it("offers every template, marks how the PDF travels and disables one Relay cannot fill", async () => {
	getOutstandingSendPreview.mockResolvedValue(PREVIEW)
	await mount(OutstandingSendSheet, { open: true, row: { customer: "CUST-A" } })
	const options = findAll("[data-send-template]")
	expect(options.map((option) => option.dataset.sendTemplate)).toEqual([VIDEO, DOCUMENT, REMINDER])
	expect(options.map((option) => option.querySelector("input").checked)).toEqual([false, true, false])
	expect(find(`[data-send-template="${VIDEO}"] input`).disabled).toBe(true)
	expect(find(`[data-send-template="${VIDEO}"]`).textContent).toContain("video header")
	expect(find(`[data-send-template="${DOCUMENT}"]`).textContent).toContain("PDF in the message")
	expect(find(`[data-send-template="${REMINDER}"]`).textContent).toContain("PDF sent after the message")
})

it("previews and sends with the template the user picks", async () => {
	getOutstandingSendPreview.mockResolvedValue(PREVIEW)
	queueOutstandingSends.mockResolvedValue(singleJob("queued"))
	getOutstandingSendJob.mockResolvedValue(singleJob("running"))
	await mount(OutstandingSendSheet, { open: true, row: { customer: "CUST-A" } })
	getOutstandingSendPreview.mockResolvedValue({ ...PREVIEW, action: REMINDER, text: "Reminder text" })
	find(`[data-send-template="${REMINDER}"] input`).click()
	await flush()
	expect(getOutstandingSendPreview).toHaveBeenLastCalledWith("CUST-A", REMINDER)
	expect(find("[data-send-message]").textContent).toContain("Reminder text")
	find("[data-send-submit]").click()
	await flush()
	expect(queueOutstandingSends.mock.calls[0].slice(0, 2)).toEqual([["CUST-A"], REMINDER])
})

it("says when no template is set up and blocks Send", async () => {
	getOutstandingSendTemplates.mockResolvedValue([])
	await mount(OutstandingSendSheet, { open: true, row: { customer: "CUST-A" } })
	expect(find("[data-send-templates]").textContent).toContain("No WhatsApp template is set up")
	expect(getOutstandingSendPreview).not.toHaveBeenCalled()
	expect(find("[data-send-submit]").disabled).toBe(true)
})

it("shows the server's reason when the preview fails and blocks Send", async () => {
	getOutstandingSendPreview.mockRejectedValue(new Error("Template collection_doc could not be read from WhatsApp"))
	await mount(OutstandingSendSheet, { open: true, row: { customer: "CUST-A" } })
	expect(find("[data-send-error]").textContent).toContain("could not be read from WhatsApp")
	expect(find("[data-send-submit]").disabled).toBe(true)
})

it("blocks the bulk confirm until a template can be chosen", async () => {
	getOutstandingSendTemplates.mockResolvedValue([TEMPLATES[0]])
	await mount(OutstandingSendBar, { keys: ["CUST-A"] })
	find("[data-send-bar-send]").click()
	await flush()
	expect(find("[data-send-confirm]").disabled).toBe(true)
})

it("shows the selection count and sends the selected customers after a confirm", async () => {
	queueOutstandingSends.mockResolvedValue({ job: "J1", status: "queued", done: 0, total: 2, results: [] })
	getOutstandingSendJob.mockResolvedValue({
		job: "J1",
		status: "done",
		done: 2,
		total: 2,
		results: [
			{ customer: "CUST-A", customer_name: "Alpha Traders", status: "sent", numbers: ["+919800000001"], error: null },
			{ customer: "CUST-C", customer_name: "Gamma Stores", status: "skipped", numbers: [], error: "No WhatsApp number" },
		],
	})
	const clear = vi.fn()
	await mount(OutstandingSendBar, { keys: ["CUST-A", "CUST-C"], onClear: clear })
	expect(find("[data-send-bar]").textContent).toContain("2 selected")
	find("[data-send-bar-send]").click()
	await flush()
	expect(queueOutstandingSends).not.toHaveBeenCalled()
	expect(find("[data-send-confirm]").textContent).toContain("2 customers")
	expect(findAll("[data-send-template]").map((option) => option.dataset.sendTemplate)).toEqual([VIDEO, DOCUMENT, REMINDER])
	find(`[data-send-template="${REMINDER}"] input`).click()
	await flush()
	find("[data-send-confirm]").click()
	await flush()
	expect(queueOutstandingSends.mock.calls[0].slice(0, 2)).toEqual([["CUST-A", "CUST-C"], REMINDER])
	expect(socket.on).toHaveBeenCalledWith("outstanding_send_progress", expect.any(Function))
	await flush()
	expect(getOutstandingSendJob).toHaveBeenCalledWith("J1")
	expect(find("[data-send-progress]").textContent).toContain("2 / 2")
	expect(find('[data-send-row="CUST-A"]').textContent).toContain("Sent")
	expect(find('[data-send-row="CUST-C"]').textContent).toContain("No WhatsApp number")
	expect(find("[data-send-retry]")).toBeNull()
})

it("updates from realtime progress and retries only the failed customers with a new key", async () => {
	queueOutstandingSends.mockResolvedValueOnce({ job: "J1", action: DOCUMENT, status: "queued", done: 0, total: 2, results: [] })
	getOutstandingSendJob.mockResolvedValue({ job: "J1", action: DOCUMENT, status: "running", done: 0, total: 2, results: [] })
	await mount(OutstandingSendBar, { keys: ["CUST-A", "CUST-B"] })
	find("[data-send-bar-send]").click()
	await flush()
	find("[data-send-confirm]").click()
	await flush()
	const onProgress = socket.on.mock.calls.find(([event]) => event === "outstanding_send_progress")[1]
	onProgress({ job: "other", status: "done", done: 9, total: 9, results: [] })
	onProgress({
		job: "J1",
		action: DOCUMENT,
		status: "done",
		done: 2,
		total: 2,
		results: [
			{ customer: "CUST-A", customer_name: "Alpha Traders", status: "sent", numbers: ["+919800000001"], error: null },
			{ customer: "CUST-B", customer_name: "Beta Mart", status: "failed", numbers: [], error: "Hub refused" },
		],
	})
	await flush()
	expect(find("[data-send-progress]").textContent).toContain("2 / 2")
	expect(find('[data-send-row="CUST-B"]').textContent).toContain("Hub refused")
	queueOutstandingSends.mockResolvedValueOnce({ job: "J2", status: "queued", done: 0, total: 1, results: [] })
	find("[data-send-retry]").click()
	await flush()
	const [customers, action, key] = queueOutstandingSends.mock.calls[1]
	expect([customers, action]).toEqual([["CUST-B"], DOCUMENT])
	expect(key).not.toBe(queueOutstandingSends.mock.calls[0][2])
})

it("makes request keys without crypto.randomUUID, which plain-http pages lack", async () => {
	const { createRequestKey } = await import("./outstanding-send")
	vi.stubGlobal("crypto", { getRandomValues: globalThis.crypto.getRandomValues.bind(globalThis.crypto) })
	try {
		const keys = [createRequestKey(), createRequestKey()]
		for (const key of keys) expect(key).toMatch(/^[0-9a-f]{32}$/)
		expect(keys[0]).not.toBe(keys[1])
	} finally {
		vi.unstubAllGlobals()
	}
})
