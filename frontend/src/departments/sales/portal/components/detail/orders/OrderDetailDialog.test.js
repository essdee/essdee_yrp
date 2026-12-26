// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia, setActivePinia } from "pinia"
import { RouterView, createMemoryHistory, createRouter } from "vue-router"
import { getTimeline } from "@/api/common"
import { notifyError } from "@/api/notify"
import { getOrder } from "@/api/orders"
import { useBootStore } from "@/stores/boot"
import { releaseSocket } from "@/realtime/socket"
import OrderDetailDialog from "./OrderDetailDialog.vue"

vi.mock("@/api/orders", async (importOriginal) => ({ ...(await importOriginal()), getOrder: vi.fn() }))
vi.mock("@/api/common", async (importOriginal) => ({ ...(await importOriginal()), getTimeline: vi.fn() }))
vi.mock("@/api/notify", async (importOriginal) => ({ ...(await importOriginal()), notifyError: vi.fn() }))
vi.mock("@/components/customer/CustomerSummaryCard.vue", () => ({ default: { render: () => null } }))
const socket = vi.hoisted(() => ({ connected: false, on: vi.fn(), off: vi.fn(), emit: vi.fn() }))
vi.mock("@/realtime/socket", () => ({ acquireSocket: () => socket, releaseSocket: vi.fn() }))

let app = null

async function settle() {
	for (let step = 0; step < 5; step += 1) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
}

async function open(name) {
	const pinia = createPinia()
	setActivePinia(pinia)
	useBootStore().isInternal = true
	const router = createRouter({
		history: createMemoryHistory(),
		routes: [
			{ path: "/orders", name: "orders", component: { render: () => null } },
			{ path: "/orders/:name", name: "orders-detail", component: OrderDetailDialog, meta: { list: { key: "orders" } } },
		],
	})
	await router.push(`/orders/${name}`)
	app = createApp({ render: () => h(RouterView) }).use(router).use(pinia)
	app.mount(document.createElement("div"))
}

describe("order detail dialog", () => {
	beforeEach(() => {
		vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
		getOrder.mockReset()
		getTimeline.mockReset()
		notifyError.mockReset()
		socket.connected = false
		socket.on.mockClear()
		socket.off.mockClear()
		socket.emit.mockClear()
		releaseSocket.mockClear()
	})
	afterEach(() => app?.unmount())

	it("requests the activity with the order, not after it", async () => {
		let resolveOrder
		getOrder.mockReturnValue(new Promise((resolve) => (resolveOrder = resolve)))
		getTimeline.mockResolvedValue([])
		await open("ORD-1")
		await settle()
		expect(getOrder).toHaveBeenCalledWith("ORD-1")
		expect(getTimeline).toHaveBeenCalledWith("YRP Sales Order", "ORD-1")
		resolveOrder({ name: "ORD-1", docstatus: 1, grid: { size_types: {}, groups: [] } })
		await settle()
		expect(getTimeline).toHaveBeenCalledOnce()
	})

	it("toasts once for a missing order, not again for its activity", async () => {
		const missing = Object.assign(new Error("Not found"), { name: "FrappeError" })
		getOrder.mockRejectedValue(missing)
		getTimeline.mockRejectedValue(missing)
		await open("ORD-404")
		await settle()
		expect(notifyError).toHaveBeenCalledOnce()
	})

	function order({ pending = 0, history = "2-01/09(PS-OLD);1-10/10(PS-NEW)", last = "4-12/10(PS-OTHER-ORDER)" } = {}) {
		return {
			name: "ORD-1", docstatus: 1,
			grid: {
				size_types: { Alpha: [{ slot: "size1", label: "S" }, { slot: "size3", label: "L" }] },
				groups: [{
					key: "one", product: "Vest", product_name: "Vest", size_type: "Alpha", uom: "Box",
					qty: { S: 6, L: 3 }, base_qty: { S: 2, L: 1 }, multiplier: 3,
					pending: { S: pending, L: 0 }, pending_base: { S: pending, L: 0 }, pending_multiplier: 1,
					cancelled: { S: 1 }, cancelled_base: { S: 1 }, cancelled_multiplier: 1,
					last_dispatch: last, dispatch_detail: history, attributes: {}, rows: {},
				}],
			},
		}
	}

	it("matches Fusion's order timeline without a synthetic creation event while retaining its audit", async () => {
		getOrder.mockResolvedValue({ ...order(), creation: "2026-10-15 16:33:28", owner: "existing@example.com" })
		getTimeline.mockResolvedValue({ comments: [], can_comment: false })
		await open("ORD-1")
		await settle()
		const activity = document.querySelector("[data-document-timeline]")
		expect(activity.textContent).toContain("0 tracked events")
		expect(activity.textContent).not.toContain("Document created")
		expect(activity.querySelector("textarea")).toBeNull()
		expect(document.querySelector("[data-document-audit]").textContent).toContain("Created On")
	})

	it("keeps last dispatch visible after fulfilment and restores dispatch history in original and cancelled size matrices", async () => {
		getOrder.mockResolvedValue(order())
		getTimeline.mockResolvedValue([])
		await open("ORD-1")
		await settle()
		const original = [...document.querySelectorAll("details")].find((node) => node.textContent.includes("Original Item Details"))
		const cancelled = [...document.querySelectorAll("details")].find((node) => node.textContent.includes("Cancelled Item Details"))
		expect(original.open).toBe(true)
		expect(original.textContent).toContain("Last Dispatch")
		expect(original.textContent).toContain("4-12/10(PS-OTHER-ORDER)")
		for (const section of [original, cancelled]) {
			expect(section.textContent).toContain("Dispatch Detail")
			expect(section.textContent).toContain("2-01/09(PS-OLD);1-10/10(PS-NEW)")
			expect([...section.querySelectorAll("th")].map((node) => node.textContent.trim())).toEqual(expect.arrayContaining(["S", "L", "Mult.", "Total Boxes", "Dispatch Detail"]))
		}
		expect(original.querySelector("[data-grand-total]").textContent).toContain("9")
	})

	it("renders Fusion last dispatch before pending sizes, with the legacy empty history marker", async () => {
		getOrder.mockResolvedValue(order({ pending: 2, history: "", last: null }))
		getTimeline.mockResolvedValue([])
		await open("ORD-1")
		await settle()
		const pending = [...document.querySelectorAll("section")].find((node) => node.textContent.startsWith("Pending Item Details"))
		const headers = [...pending.querySelectorAll("th")].map((node) => node.textContent.trim())
		expect(headers.indexOf("Last Dispatch")).toBeLessThan(headers.indexOf("S"))
		expect(pending.textContent).toContain("—")
		expect(document.body.textContent).toContain("---")
	})

	it("stacks configured header types even when the order uses only one type", async () => {
		const doc = order({ pending: 2 })
		doc.grid.size_types.Numeric = [{ slot: "size1", label: "80 cm" }, { slot: "size3", label: "90 cm" }]
		getOrder.mockResolvedValue(doc)
		getTimeline.mockResolvedValue([])
		await open("ORD-1")
		await settle()
		const headers = [...document.querySelectorAll("[data-size-header]")].map((node) => node.textContent)
		expect(headers.some((text) => text.includes("80 cm") && text.includes("S"))).toBe(true)
		expect(headers.some((text) => text.includes("90 cm") && text.includes("L"))).toBe(true)
	})

	it("summarizes selected close lines in base boxes, as Fusion does before the multiplier", async () => {
		const doc = order({ pending: 12 })
		doc.is_open = true
		Object.assign(doc.grid.groups[0], {
			pending: { S: 12, L: 6 }, pending_base: { S: 6, L: 3 }, pending_multiplier: 2, pick_listed: true,
		})
		getOrder.mockResolvedValue(doc)
		getTimeline.mockResolvedValue([])
		await open("ORD-1")
		useBootStore().policy = ["components.orderActions.closeLines"]
		await settle()
		const close = [...document.querySelectorAll("button")].find((node) => node.textContent.trim() === "Close Selected Items")
		close.click()
		await settle()
		expect(document.querySelector("[data-close-summary]").textContent.trim()).toBe("1 selected line · 9 total boxes")
	})

	it("refreshes on dispatch events and once on reconnect, and removes socket listeners", async () => {
		getOrder.mockResolvedValue(order())
		getTimeline.mockResolvedValue([])
		await open("ORD-1")
		await settle()
		const handlers = Object.fromEntries(socket.on.mock.calls)
		handlers.connect()
		expect(socket.emit).toHaveBeenCalledWith("doc_subscribe", "YRP Sales Order", "ORD-1")
		expect(socket.emit).toHaveBeenCalledWith("doctype_subscribe", "YRP Delivery Note")
		expect(getOrder).toHaveBeenCalledTimes(1)
		handlers.doc_update({ doctype: "YRP Sales Order", name: "another" })
		expect(getOrder).toHaveBeenCalledTimes(1)
		handlers.doc_update({ doctype: "YRP Delivery Note", name: "DN-1" })
		await settle()
		expect(getOrder).toHaveBeenCalledTimes(2)
		handlers.connect()
		await settle()
		expect(getOrder).toHaveBeenCalledTimes(3)
		app.unmount()
		app = null
		for (const [event, handler] of Object.entries(handlers)) expect(socket.off).toHaveBeenCalledWith(event, handler)
		expect(releaseSocket).toHaveBeenCalledOnce()
		expect(socket.emit).toHaveBeenCalledWith("doc_unsubscribe", "YRP Sales Order", "ORD-1")
		expect(socket.emit).toHaveBeenCalledWith("doctype_unsubscribe", "YRP Delivery Note")
	})
})
