// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { createPinia, setActivePinia } from "pinia"
import { createMemoryHistory, createRouter } from "vue-router"
import { useBootStore } from "@/stores/boot"
import AppSidebar from "./AppSidebar.vue"

vi.mock("@/composables/useNavigation", () => ({ useNavigation: () => ({ value: [] }) }))
vi.mock("./ProfileMenu.vue", () => ({ default: { template: "<div />" } }))
let app

afterEach(() => {
	app?.unmount()
	document.body.innerHTML = ""
})

async function mount(canOpenRelay) {
	const page = { template: "<div />" }
	const routes = [
		{ path: "/", name: "home", component: page },
		{ path: "/whatsapp-dashboard", name: "relay-dashboard", component: page },
	]
	const router = createRouter({ history: createMemoryHistory(), routes })
	await router.push("/")
	const pinia = createPinia()
	setActivePinia(pinia)
	useBootStore().canOpenRelay = canOpenRelay
	const root = document.createElement("div")
	document.body.append(root)
	app = createApp(AppSidebar).use(pinia).use(router)
	app.mount(root)
	await nextTick()
	return root
}

describe("sidebar relay link", () => {
	it("opens Relay in a new tab for Relay users", async () => {
		const link = (await mount(true)).querySelector("[data-relay-link] a")
		expect(link.getAttribute("href")).toBe("/relay")
		expect(link.getAttribute("target")).toBe("_blank")
		expect(link.getAttribute("rel")).toBe("noopener")
		expect(link.getAttribute("title")).toBe("Relay")
	})

	it("opens the WhatsApp dashboard page for Relay users", async () => {
		const link = (await mount(true)).querySelector("[data-relay-dashboard-link]")
		expect(link.getAttribute("href")).toBe("/whatsapp-dashboard")
		expect(link.getAttribute("target")).toBeNull()
		expect(link.getAttribute("title")).toBe("WhatsApp Dashboard")
	})

	it("is hidden from everyone else", async () => {
		const sidebar = await mount(false)
		expect(sidebar.querySelector("[data-relay-link]")).toBeNull()
		expect(sidebar.querySelector("[data-relay-dashboard-link]")).toBeNull()
	})
})
