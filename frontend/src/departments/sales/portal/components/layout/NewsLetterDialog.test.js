// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia, setActivePinia } from "pinia"
import { RouterView, createMemoryHistory, createRouter } from "vue-router"
import { getPendingNewsLetters } from "@/api/news-letter"
import { acquireSocket } from "@/realtime/socket"
import { useBootStore } from "@/stores/boot"
import { useSessionStore } from "@/stores/session"
import NewsLetterDialog from "./NewsLetterDialog.vue"

vi.mock("@/api/news-letter", () => ({ getPendingNewsLetters: vi.fn(), acknowledgeNewsLetter: vi.fn() }))
vi.mock("@/realtime/socket", () => ({ acquireSocket: vi.fn(), releaseSocket: vi.fn() }))

let app = null
let router = null
let handlers = {}

async function settle() {
	for (let step = 0; step < 5; step += 1) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
}

async function mount({ hasNewsLetters }) {
	const pinia = createPinia()
	setActivePinia(pinia)
	const boot = useBootStore()
	Object.assign(boot, { user: "a@example.invalid", hasNewsLetters, socket: { site: "yrp.site" } })
	useSessionStore().user = "a@example.invalid"
	const page = { render: () => null }
	router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/orders", component: page }, { path: "/masters", component: page }] })
	await router.push("/orders")
	app = createApp({ render: () => [h(RouterView), h(NewsLetterDialog)] }).use(router).use(pinia)
	app.mount(document.createElement("div"))
	await settle()
}

describe("news letter dialog", () => {
	beforeEach(() => {
		handlers = {}
		getPendingNewsLetters.mockReset().mockResolvedValue([])
		acquireSocket.mockReset().mockReturnValue({ connected: true, on: (event, handler) => (handlers[event] = handler), off: vi.fn() })
	})
	afterEach(() => app?.unmount())

	it("asks per page only while the boot says the user has an unread news letter", async () => {
		await mount({ hasNewsLetters: true })
		await router.push("/masters")
		await settle()
		expect(getPendingNewsLetters.mock.calls.map(([route]) => route)).toEqual(["/orders", "/masters"])
	})

	it("skips the page checks without one, until a saved news letter arrives over Socket.IO", async () => {
		await mount({ hasNewsLetters: false })
		await router.push("/masters")
		await settle()
		expect(getPendingNewsLetters).not.toHaveBeenCalled()

		handlers.partner_news_letter_update()
		await settle()
		expect(getPendingNewsLetters).toHaveBeenCalledOnce()
		expect(getPendingNewsLetters).toHaveBeenCalledWith("/masters")
	})
})
