// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { createPinia, setActivePinia } from "pinia"
import { createMemoryHistory, createRouter } from "vue-router"
import { useBootStore } from "@/stores/boot"
import BottomNav from "./BottomNav.vue"

let links = []
vi.mock("@/composables/useNavigation", () => ({ useNavigation: () => ({ value: links }) }))
vi.mock("@/auth/passkey", () => ({ hasPasskeyLogin: vi.fn(async () => true) }))
vi.mock("./PasskeysDialog.vue", () => ({ default: { props: ["open"], template: '<div v-if="open" data-passkey-dialog />' } }))
let mediaListener
vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: (_, listener) => { mediaListener = listener }, removeEventListener: vi.fn() }))
let app

afterEach(() => {
	app?.unmount()
	document.body.innerHTML = ""
})

describe("mobile account access", () => {
	it.each([0, 1, 4, 6])("offers theme and logout controls with %i permitted workspaces", async (count) => {
		links = Array.from({ length: count }, (_, index) => ({ name: `workspace-${index}`, label: `Workspace ${index}`, to: "/", icon: "home" }))
		const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: { template: "<div />" } }] })
		await router.push("/")
		const root = document.createElement("div")
		document.body.append(root)
		app = createApp(BottomNav).use(createPinia()).use(router)
		app.mount(root)
		await nextTick()
		const trigger = root.querySelector('nav button[aria-haspopup="dialog"]')
		expect(trigger.textContent.trim()).toBe(count > 4 ? "More" : "Account")
		trigger.click()
		await nextTick()
		await new Promise((resolve) => setTimeout(resolve))
		const sheet = document.querySelector("[data-more-sheet]")
		expect(sheet.textContent).toContain("Logout")
		expect(sheet.querySelector("[data-passkeys-menu]")).not.toBeNull()
		expect(sheet.textContent).toMatch(/Light Mode|Dark Mode/)
		expect(trigger.getAttribute("aria-expanded")).toBe("true")
		if (count === 0) {
			sheet.querySelector("[data-passkeys-menu]").click()
			await nextTick()
			expect(document.querySelector("[data-passkey-dialog]")).not.toBeNull()
		} else {
			mediaListener({ matches: true })
			await nextTick()
			expect(document.querySelector("[data-more-sheet]")).toBeNull()
			expect(trigger.getAttribute("aria-expanded")).toBe("false")
			expect(document.body.style.pointerEvents).not.toBe("none")
		}
	})

	it("highlights the page's item the same way for tabs, More items and pages outside the workspace route", async () => {
		links = ["a", "b", "c", "d", "e", "f"].map((name) => ({ name, label: name, to: `/${name}`, icon: "home" }))
		const page = { template: "<div />" }
		const routes = [...links.map((link) => ({ path: link.to, component: page })), { path: "/a/x/edit", component: page }, { path: "/f/x/location/y", component: page }]
		const router = createRouter({ history: createMemoryHistory(), routes })
		const root = document.createElement("div")
		document.body.append(root)
		app = createApp(BottomNav).use(createPinia()).use(router)
		const current = () => [...root.querySelectorAll("nav a[aria-current]")].map((link) => link.textContent.trim())
		const more = () => root.querySelector('nav button[aria-haspopup="dialog"]')
		await router.push("/a/x/edit")
		app.mount(root)
		await nextTick()
		expect(current()).toEqual(["a"])
		expect(more().className).not.toContain("text-accent")
		for (const path of ["/e", "/f/x/location/y"]) {
			await router.push(path)
			await nextTick()
			expect(current()).toEqual([])
			expect(more().className).toContain("text-accent")
		}
		more().click()
		await nextTick()
		expect([...document.querySelectorAll("[data-more-sheet] a[aria-current]")].map((link) => link.textContent.trim())).toEqual(["f"])
	})
})

describe("relay link", () => {
	async function openSheet(canOpenRelay) {
		links = []
		const page = { template: "<div />" }
		const routes = [{ path: "/", component: page }, { path: "/whatsapp-dashboard", name: "relay-dashboard", component: page }]
		const router = createRouter({ history: createMemoryHistory(), routes })
		await router.push("/")
		const pinia = createPinia()
		setActivePinia(pinia)
		useBootStore().canOpenRelay = canOpenRelay
		const root = document.createElement("div")
		document.body.append(root)
		app = createApp(BottomNav).use(pinia).use(router)
		app.mount(root)
		await nextTick()
		root.querySelector('nav button[aria-haspopup="dialog"]').click()
		await nextTick()
		return document.querySelector("[data-more-sheet]")
	}

	it("opens Relay in a new tab for Relay users", async () => {
		const link = (await openSheet(true)).querySelector("[data-relay-link]")
		expect(link.getAttribute("href")).toBe("/relay")
		expect(link.getAttribute("target")).toBe("_blank")
		expect(link.getAttribute("rel")).toBe("noopener")
	})

	it("opens the WhatsApp dashboard page for Relay users", async () => {
		const link = (await openSheet(true)).querySelector("[data-relay-dashboard-link]")
		expect(link.getAttribute("href")).toBe("/whatsapp-dashboard")
		expect(link.getAttribute("target")).toBeNull()
	})

	it("is hidden from everyone else", async () => {
		const sheet = await openSheet(false)
		expect(sheet.querySelector("[data-relay-link]")).toBeNull()
		expect(sheet.querySelector("[data-relay-dashboard-link]")).toBeNull()
	})
})
