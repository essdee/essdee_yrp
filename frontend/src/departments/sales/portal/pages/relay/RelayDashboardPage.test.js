// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { createPinia } from "pinia"
import { getRelayDashboard } from "@/api/relay"
import RelayDashboardPage from "./RelayDashboardPage.vue"

vi.mock("@/api/relay", () => ({ getRelayDashboard: vi.fn() }))
let app

afterEach(() => {
	app?.unmount()
	document.body.innerHTML = ""
	vi.clearAllMocks()
})

const figures = (values) => ({ chats: 0, unread: 0, read: 0, awaiting_reply: 0, awaiting_over_24h: 0, open_tickets: 0, unassigned_tickets: 0, ...values })
const DASHBOARD = {
	date: "2026-11-25",
	business_types: [
		{ doctype: "Customer", label: "Customers" },
		{ doctype: "YRP Retailer", label: "Retailers" },
	],
	current: [figures({ business_type: "Customer", chats: 4, awaiting_reply: 2 }), figures({ business_type: "YRP Retailer", chats: 6, awaiting_reply: 1 })],
	day: [
		{ business_type: "Customer", incoming: 3 },
		{ business_type: "YRP Retailer", incoming: 5 },
	],
	trend: [
		{ date: "2026-11-24", incoming: 1 },
		{ date: "2026-11-25", incoming: 8 },
	],
	members: [{ user: "member@example.invalid", full_name: "ZZ Member", open_tickets: 2, replies: 7, chats_replied: 3, tickets_closed: 1 }],
	sees_every_member: true,
}

async function mount(dashboard) {
	getRelayDashboard.mockResolvedValue(dashboard)
	const root = document.createElement("div")
	document.body.append(root)
	app = createApp(RelayDashboardPage).use(createPinia())
	app.mount(root)
	await vi.waitFor(() => expect(root.querySelector('[aria-label="Loading the WhatsApp dashboard"]')).toBeNull())
	await nextTick()
	return root
}

const card = (root, label) => root.querySelector(`[data-card="${label}"]`)

describe("WhatsApp dashboard page", () => {
	it("shows the figures as cards, the 7-day chart, business tiles and the team", async () => {
		const root = await mount(DASHBOARD)
		expect(getRelayDashboard).toHaveBeenCalledOnce()
		expect(card(root, "Waiting reply").querySelector("[data-value]").textContent.trim()).toBe("3")
		expect(card(root, "Messages in").querySelector("[data-delta]").textContent).toContain("▲ 7")
		expect(card(root, "Waiting > 24 h").className).not.toContain("bg-surface-red-1")
		expect(root.querySelectorAll("[data-chart-day]")).toHaveLength(2)
		expect(root.querySelector('[data-business-tile="Customers"] [data-figure="awaiting_reply"]').textContent.trim()).toBe("2")
		expect(root.querySelector('[data-member="member@example.invalid"] [data-replies]').textContent.trim()).toBe("7")
	})

	it("marks an action figure red when it needs work", async () => {
		const current = [{ ...DASHBOARD.current[0], awaiting_over_24h: 4, unassigned_tickets: 1 }, DASHBOARD.current[1]]
		const root = await mount({ ...DASHBOARD, current })
		expect(card(root, "Waiting > 24 h").className).toContain("bg-surface-red-1")
		expect(card(root, "Open tickets").querySelector("[data-note]").textContent).toBe("1 unassigned")
	})

	it("loads again on Refresh", async () => {
		const root = await mount(DASHBOARD)
		;[...root.querySelectorAll("button")].find((button) => button.textContent.includes("Refresh")).click()
		await nextTick()
		expect(getRelayDashboard).toHaveBeenCalledTimes(2)
	})

	it("explains a user without access to the business types", async () => {
		const root = await mount({ ...DASHBOARD, business_types: [], current: [], day: [], members: [] })
		expect(root.textContent).toContain("Relay gives you no access")
		expect(root.querySelector("[data-card]")).toBeNull()
	})
})
