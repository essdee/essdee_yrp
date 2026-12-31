// @vitest-environment jsdom
import { expect, it, vi } from "vitest"
import { createApp } from "vue"
import { createPinia } from "pinia"
import TemplateMedia from "./TemplateMedia.vue"
vi.mock("./ImageCropper.vue", () => ({ default: { render: () => null } }))
vi.mock("@/components/ui/Dialog.vue", () => ({ default: { render: () => null } }))
it("keeps every media upload control named and keyboard focusable", () => {
	const root = document.createElement("div"); document.body.append(root)
	const app = createApp(TemplateMedia, { detail: { name: "ITEM-A", image: "/test.png", catalogue_images: [] }, canEdit: true }).use(createPinia())
	app.mount(root)
	const inputs = [...root.querySelectorAll('input[type="file"]')]
	expect(inputs).toHaveLength(4)
	for (const input of inputs) {
		expect(input.getAttribute("aria-label")).toMatch(/Upload|Replace|Add/)
		expect(input.classList.contains("hidden")).toBe(false)
		expect(input.classList.contains("sr-only")).toBe(true)
		input.focus(); expect(document.activeElement).toBe(input)
		expect(input.closest("label").className).toContain("focus-within:ring")
	}
	app.unmount(); root.remove()
})
