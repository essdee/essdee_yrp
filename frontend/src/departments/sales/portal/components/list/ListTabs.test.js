// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import ListTabs from "./ListTabs.vue"

const tabs = [{ key: "all", label: "All" }]
let app = null

function mountTabs(props) {
	const root = document.createElement("div")
	app = createApp({ render: () => h(ListTabs, { tabs, modelValue: "all", counts: { all: 1000 }, ...props }) })
	app.mount(root)
	return root
}

describe("list tabs count", () => {
	afterEach(() => app?.unmount())

	it("shows an estimated count as 1000+ and loads the exact count on click (Fusion)", async () => {
		const loads = []
		const count = mountTabs({ isApproximate: true, onLoadExactCount: () => loads.push(true) }).querySelector("[data-tab-count]")
		expect([count.textContent.trim(), count.title]).toEqual(["1000+", "Click to load exact count"])
		count.click()
		await nextTick()
		expect(loads).toHaveLength(1)
	})

	it("shows an exact count as it is, and a click does nothing", () => {
		const loads = []
		const count = mountTabs({ onLoadExactCount: () => loads.push(true) }).querySelector("[data-tab-count]")
		count.click()
		expect([count.textContent.trim(), count.title, loads]).toEqual(["1000", "", []])
	})
})

describe("list tabs scroll", () => {
	afterEach(() => {
		app?.unmount()
		delete Element.prototype.scrollIntoView
	})

	it("scrolls the tab the page opens on into view", async () => {
		const scrolled = []
		Element.prototype.scrollIntoView = vi.fn(function () {
			scrolled.push(this.textContent.trim())
		})
		const many = [{ key: "first", label: "First" }, { key: "last", label: "Last" }]
		mountTabs({ tabs: many, modelValue: "last", counts: {} })
		await nextTick()
		expect(scrolled).toEqual(["Last"])
	})
})
