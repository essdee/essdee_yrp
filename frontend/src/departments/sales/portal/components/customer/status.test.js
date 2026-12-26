import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createSSRApp, effectScope } from "vue"
import { renderToString } from "vue/server-renderer"
import { createPinia, setActivePinia } from "pinia"
import { useBootStore } from "@/stores/boot"
import CustomerName from "./CustomerName.vue"
import CustomerStatusIcons from "./CustomerStatusIcons.vue"
import { clearCustomerStatuses, getStatusIcon, loadCustomerStatuses, setCustomerStatus, useCustomerStatus } from "./status"

const FUSION = [
	["sd-full-clear", "star", "Full Clear", "#059669"],
	["sd-clear", "checkMark", "Clear", "#059669"],
	["sd-warning", "flag", "Warning", "#d97706"],
	["sd-full-tight", "wrench", "Full Tight", "#dc2626"],
	["sd-stop", "ban", "Stop", "#dc2626"],
	["solid-info", "circleInfo", "Not Set", "#9e9e9e"],
]

const render = (component, props, pinia) => {
	const app = createSSRApp(component, props)
	if (pinia) app.use(pinia)
	return renderToString(app)
}

describe("customer status icons", () => {
	it.each(FUSION)("maps %s to the Fusion glyph, label and colour", (key, glyph, label, color) => {
		expect(getStatusIcon({ key })).toEqual({ key, glyph, label, color })
	})

	it("falls back to Not Set for an unknown or missing key", () => {
		expect(getStatusIcon({ key: "sd-bogus" })).toMatchObject({ key: "solid-info", glyph: "circleInfo", label: "Not Set" })
		expect(getStatusIcon(null).key).toBe("solid-info")
	})

	it("prefers the backend label and range colour", () => {
		expect(getStatusIcon({ key: "sd-clear", label: "Clear", color: "#4F9DD9" }).color).toBe("#4F9DD9")
	})


	it.each(FUSION)("draws %s in its colour with a tinted box", async (key, _glyph, label, color) => {
		const html = await render(CustomerStatusIcons, { credit: { key }, payment: { key: "sd-stop" } })
		expect(html).toContain(`aria-label="Credit: ${label}"`)
		expect(html).toContain(`background-color:${color}18;color:${color};`)
		expect(html).toContain('aria-label="Payment: Stop"')
		expect(html.match(/data-status=/g)).toHaveLength(2)
	})

	it("keeps the fixed Fusion colour in lists; the hover card uses the range colour", async () => {
		const credit = { key: "sd-clear", label: "Clear", color: "#4F9DD9" }
		const list = await render(CustomerStatusIcons, { credit, payment: null })
		const card = await render(CustomerStatusIcons, { credit, payment: null, large: true, rangeColors: true })
		expect(list).toContain("color:#059669;")
		expect(list).not.toContain("#4F9DD9")
		expect(card).toContain("color:#4F9DD9;")
	})
})

const STATUSES = {
	"CUST-1": {
		credit: { key: "sd-warning", label: "Warning", color: "#ECAD4B" },
		payment: { key: "solid-info", label: "Not Set", color: null },
	},
}
const toReply = (statuses) => {
	const views = []
	const index = (view) => {
		if (!views.includes(view)) views.push(view)
		return views.indexOf(view)
	}
	return { statuses: views, customers: Object.fromEntries(Object.entries(statuses).map(([name, status]) => [name, [index(status.credit), index(status.payment)]])) }
}
const flush = () => new Promise((resolve) => setTimeout(resolve))

function stubStatuses(statuses = STATUSES) {
	clearCustomerStatuses()
	vi.stubGlobal(
		"fetch",
		vi.fn(async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => ({ message: toReply(statuses) }) })),
	)
}

describe("customer status map", () => {
	let scope
	const useStatus = (customer) => scope.run(() => useCustomerStatus(customer))
	afterEach(() => scope.stop())
	beforeEach(() => {
		scope = effectScope()
		setActivePinia(createPinia())
		useBootStore().user = "a@example.invalid"
		stubStatuses()
	})

	it("loads every readable customer's status in one request per session", async () => {
		const first = useStatus("CUST-1")
		const second = useStatus("CUST-2")
		useStatus("CUST-1")
		expect([first.value, second.value]).toEqual([null, null])
		await flush()
		expect(fetch).toHaveBeenCalledTimes(1)
		expect(fetch.mock.calls[0][0]).not.toContain("customers=")
		expect(first.value.credit).toEqual({ key: "sd-warning", glyph: "flag", label: "Warning", color: "#ECAD4B" })
		expect(first.value.payment.color).toBe("#9e9e9e")
		expect(second.value).toBe(null)
		useStatus("CUST-3")
		await flush()
		expect(fetch).toHaveBeenCalledTimes(1)
	})

	it("takes the hover card's fresher status for every name", async () => {
		const name = useStatus("CUST-1")
		await flush()
		setCustomerStatus("CUST-1", { credit: { key: "sd-stop", label: "Stop" }, payment: null })
		expect(name.value.credit).toMatchObject({ key: "sd-stop", color: "#dc2626" })
		expect(fetch).toHaveBeenCalledTimes(1)
	})

	it("asks again after a failed request", async () => {
		fetch.mockResolvedValueOnce({ ok: false, status: 500, headers: new Headers(), json: async () => ({}) })
		await loadCustomerStatuses()
		await loadCustomerStatuses()
		expect(fetch).toHaveBeenCalledTimes(2)
	})
})

describe("CustomerName", () => {
	const pinia = () => {
		const store = createPinia()
		setActivePinia(store)
		useBootStore().permissions = { Customer: { read: true } }
		return store
	}

	it("renders the name, then the icon group as the hover trigger", async () => {
		const store = pinia()
		stubStatuses()
		await loadCustomerStatuses()
		const html = await render(CustomerName, { customer: "CUST-1", label: "Ravi Traders", subtitle: "North Team · Tiruppur" }, store)
		expect(html).toContain('aria-label="Credit: Warning"')
		expect(html.indexOf("Ravi Traders")).toBeLessThan(html.indexOf("data-status-icons"))
		expect(html).toMatch(/<button[^>]*aria-label="Ravi Traders, show customer details"[^>]*>.*data-status-icons/s)
		expect(html).toContain("North Team · Tiruppur")
		expect(html).not.toContain("decoration-dotted")
	})

	it("draws no icons before the status loads or for an unreadable customer", async () => {
		stubStatuses({})
		const html = await render(CustomerName, { customer: "CUST-7", label: "Hidden Traders" }, pinia())
		expect(html).toContain("Hidden Traders")
		expect(html).not.toContain("data-status-icons")
	})

	it("shows the id beside a different name, but not a name that differs only by outer spaces", async () => {
		stubStatuses({})
		const named = await render(CustomerName, { customer: "CUST-1", label: "Ravi Traders", showId: true }, pinia())
		expect(named).toContain(">CUST-1<")
		const spaced = await render(CustomerName, { customer: "ANIL DRESSES", label: "ANIL DRESSES ", showId: true }, pinia())
		expect(spaced.match(/ANIL DRESSES/g)).toHaveLength(2)
	})

	it("shows only the name without Customer access", async () => {
		const store = createPinia()
		setActivePinia(store)
		useBootStore().permissions = {}
		stubStatuses()
		const html = await render(CustomerName, { customer: "CUST-1", label: "Ravi Traders" }, store)
		await flush()
		expect(fetch).not.toHaveBeenCalled()
		expect(html).toContain("Ravi Traders")
		expect(html).not.toContain("data-status-icons")
	})
})
