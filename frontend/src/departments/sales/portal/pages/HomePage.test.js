// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp } from "vue"
import { createPinia } from "pinia"
import HomePage from "./HomePage.vue"

vi.mock("@/composables/useNavigation", () => ({ useNavigation: () => ({ value: [] }) }))
let app
afterEach(() => { app?.unmount(); document.body.innerHTML = "" })
it("explains mobile access when the account has no web workspace", () => {
	const root = document.createElement("div")
	document.body.append(root)
	app = createApp(HomePage).use(createPinia())
	app.mount(root)
	expect(root.querySelector("[data-home-empty]").textContent).toContain("Distributor and Retailer accounts use the mobile app")
	expect(root.textContent).not.toContain("No workspaces available")
})
