// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick, ref } from "vue"
import LinkInput from "./LinkInput.vue"

vi.mock("./link-search", () => ({ hasLinkTitle: () => false }))
vi.mock("./useLinkSearch", () => ({
	useLinkSearch: () => ({ options: ref([{ value: "GAYATHRI AGENCIES" }, { value: "GAYATRI HOSIERY" }]), isSearching: ref(false), run: vi.fn(), type: vi.fn(), validate: vi.fn(async () => "") }),
}))
let app, root
async function mount(selectOnTab) {
	root = document.createElement("div")
	document.body.append(root)
	const update = vi.fn()
	app = createApp({ render: () => h(LinkInput, { doctype: "Customer", selectOnTab, "onUpdate:modelValue": update }) })
	app.mount(root)
	const input = root.querySelector("input")
	input.focus()
	input.value = "GAY"
	input.dispatchEvent(new Event("input", { bubbles: true }))
	await nextTick()
	input.setAttribute("aria-expanded", "true")
	return { input, update }
}
afterEach(() => { app?.unmount(); root?.remove() })
it("commits the first order-filter suggestion on Tab without trapping focus", async () => {
	const { input, update } = await mount(true)
	const event = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true })
	input.dispatchEvent(event)
	await nextTick()
	expect(update).toHaveBeenLastCalledWith("GAYATHRI AGENCIES")
	expect(event.defaultPrevented).toBe(false)
})
it("retains normal link behavior unless the filter opts in", async () => {
	const { input, update } = await mount(false)
	input.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }))
	await nextTick()
	expect(update).not.toHaveBeenCalled()
})
it("commits the highlighted suggestion after keyboard navigation", async () => {
	const { input, update } = await mount(true)
	const active = document.createElement("div")
	active.id = "tab-test-active"
	active.dataset.linkValue = "GAYATRI HOSIERY"
	root.append(active)
	input.setAttribute("aria-activedescendant", active.id)
	input.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }))
	await nextTick()
	expect(update).toHaveBeenLastCalledWith("GAYATRI HOSIERY")
})
