// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick, reactive } from "vue"
import { call } from "@/api/client"
import MultiLinkInput from "./MultiLinkInput.vue"

vi.mock("@/api/client", () => ({ call: vi.fn() }))
Element.prototype.scrollIntoView = vi.fn()
let app
let root
const flush = async () => {
	await new Promise((resolve) => setTimeout(resolve, 20))
	await nextTick()
}
afterEach(() => {
	app?.unmount()
	root?.remove()
	vi.clearAllMocks()
})

it("refreshes open options after picking and removing, and validates without exclusions", async () => {
	call.mockImplementation(async (method, args) => {
		if (method.endsWith("validate_link")) return { name: args.value }
		const excluded = args.filters?.find((row) => row[1] === "not in")?.[2] ?? []
		return ["C1", "C2", "C3"].filter((value) => !excluded.includes(value)).map((value) => ({ value }))
	})
	const state = reactive({ modelValue: ["C1"] })
	root = document.createElement("div")
	document.body.append(root)
	app = createApp({ render: () => h(MultiLinkInput, { doctype: "Customer", ...state, "onUpdate:modelValue": (value) => { state.modelValue = value } }) })
	app.mount(root)
	root.querySelector("input").focus()
	await flush()
	expect(call.mock.lastCall[1].filters).toEqual([["name", "not in", ["C1"]]])
	const option = [...document.querySelectorAll('[role="option"]')].find((row) => row.textContent.includes("C2"))
	expect(option).toBeTruthy()
	option.click()
	await flush()
	expect(state.modelValue).toEqual(["C1", "C2"])
	expect(call.mock.lastCall[1].filters).toEqual([["name", "not in", ["C1", "C2"]]])
	root.querySelector('[aria-label="Remove C1"]').click()
	await flush()
	expect(call.mock.lastCall[1].filters).toEqual([["name", "not in", ["C2"]]])
	expect([...document.querySelectorAll('[role="option"]')].some((row) => row.textContent.includes("C1"))).toBe(true)
	const input = root.querySelector("input")
	input.value = "C3"
	input.dispatchEvent(new Event("blur"))
	await flush()
	const validation = call.mock.calls.find(([method]) => method.endsWith("validate_link"))
	expect(validation[1]).not.toHaveProperty("filters")
	expect(state.modelValue).toContain("C3")
})

function mount(state) {
	root = document.createElement("div")
	document.body.append(root)
	app = createApp({ render: () => h(MultiLinkInput, { doctype: "Customer", ...state, "onUpdate:modelValue": (value) => { state.modelValue = value } }) })
	app.mount(root)
}

it("shows a comma separated value as one pill per value", async () => {
	call.mockResolvedValue([])
	const state = reactive({ modelValue: "C1, C2,,C1" })
	mount(state)
	await flush()
	expect([...root.querySelectorAll("[data-multi-chip]")].map((chip) => chip.textContent.trim())).toEqual(["C1", "C2"])
	root.querySelector('[aria-label="Remove C1"]').click()
	await flush()
	expect(state.modelValue).toEqual(["C2"])
})

it("adds each valid value of comma separated typed text and reports the invalid ones", async () => {
	call.mockImplementation(async (method, args) => (method.endsWith("validate_link") ? (args.value === "BAD" ? null : { name: args.value }) : []))
	const state = reactive({ modelValue: ["C1"] })
	mount(state)
	const input = root.querySelector("input")
	input.value = "C2, BAD, C1"
	input.dispatchEvent(new Event("blur"))
	await flush()
	expect(state.modelValue).toEqual(["C1", "C2"])
	expect(root.querySelector('[role="alert"]').textContent).toContain("BAD")
})
