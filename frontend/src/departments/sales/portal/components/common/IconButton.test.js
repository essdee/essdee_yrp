// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h } from "vue"
import IconButton from "./IconButton.vue"

let app = null
afterEach(() => app?.unmount())

function mount(props) {
	const root = document.createElement("div")
	app = createApp({ render: () => h(IconButton, props) })
	app.mount(root)
	return root.querySelector("button")
}

it("is an icon-only button named by its label, with the count badge and click passed through", () => {
	const onClick = vi.fn()
	const button = mount({ icon: "filter", label: "Filters", count: 2, onClick })
	expect(button.getAttribute("aria-label")).toBe("Filters")
	expect(button.querySelector("svg")).not.toBeNull()
	expect(button.querySelector("[data-icon-button-count]").textContent.trim()).toBe("2")
	button.click()
	expect(onClick).toHaveBeenCalledTimes(1)
})

it("hides the badge at zero and blocks clicks while loading", () => {
	const onClick = vi.fn()
	const button = mount({ icon: "refresh", label: "Reload", loading: true, onClick })
	expect(button.querySelector("[data-icon-button-count]")).toBeNull()
	expect(button.disabled).toBe(true)
	expect(button.textContent.trim()).toBe("")
})

it("shows its tooltip on mouse hover but never on a touch screen", async () => {
	const hover = async () => {
		const button = mount({ icon: "filter", label: "Filters" })
		button.dispatchEvent(new PointerEvent("pointermove", { bubbles: true, pointerType: "mouse" }))
		await new Promise((resolve) => setTimeout(resolve, 350))
		const shown = Boolean(document.querySelector("[data-icon-button-tooltip]"))
		app.unmount()
		app = null
		return shown
	}
	expect(await hover()).toBe(true)

	window.matchMedia = (query) => ({ matches: query === "(hover: none)", addEventListener() {}, removeEventListener() {} })
	try {
		expect(await hover()).toBe(false)
	} finally {
		delete window.matchMedia
	}
})
