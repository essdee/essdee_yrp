// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import ExchangeDialog from "./ExchangeDialog.vue"
import { createExchangePackingSlip } from "@/api/return-goods"

vi.mock("@/api/return-goods", () => ({ createExchangePackingSlip: vi.fn() }))
vi.mock("@/stores/toast", () => ({ useToastStore: () => ({ success: vi.fn(), error: vi.fn() }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({ default: { template: "<div><slot/><slot name='footer'/></div>" } }))
vi.mock("@/components/ui/LinkInput.vue", () => ({
	default: {
		props: ["modelValue", "label"],
		emits: ["update:modelValue"],
		template: '<input :aria-label="label" :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)">',
	},
}))

let app
afterEach(() => { app?.unmount(); document.body.innerHTML = ""; vi.clearAllMocks() })

it.each(["Return / CN price", "Current price"])("requires an address and submits %s once", async (choice) => {
	const root = document.createElement("div")
	document.body.append(root)
	app = createApp(ExchangeDialog, { name: "LOCAL-B078", open: true })
	app.mount(root)
	const button = (label) => [...root.querySelectorAll("button")].find((node) => node.textContent.trim() === label)
	const fill = async (label, value) => {
		const input = root.querySelector(`[aria-label="${label}"]`)
		input.value = value
		input.dispatchEvent(new Event("input", { bubbles: true }))
		await nextTick()
	}
	expect(button("Create Exchange PS").disabled).toBe(true)
	await fill("Exchange Customer", "MEWAR")
	expect(button("Create Exchange PS").disabled).toBe(true)
	await fill("Delivery Address", "MEWAR-Billing")
	button(choice).click()
	await nextTick()
	expect(button("Create Exchange PS").disabled).toBe(false)
	createExchangePackingSlip.mockReturnValue(new Promise(() => {}))
	button("Create Exchange PS").click()
	await nextTick()
	expect(button("Create Exchange PS").disabled).toBe(true)
	button("Create Exchange PS").click()
	expect(createExchangePackingSlip).toHaveBeenCalledExactlyOnceWith(
		"LOCAL-B078", "MEWAR", "MEWAR-Billing", choice === "Current price" ? "current" : "return_cn",
	)
})

it("clears the address when the destination customer changes", async () => {
	const root = document.createElement("div")
	app = createApp(ExchangeDialog, { name: "LOCAL-B078", open: true })
	app.mount(root)
	const inputs = root.querySelectorAll("input")
	for (const [index, value] of [[0, "MEWAR"], [1, "MEWAR-Billing"], [0, "Other customer"]]) {
		inputs[index].value = value
		inputs[index].dispatchEvent(new Event("input", { bubbles: true }))
		await nextTick()
	}
	expect(inputs[1].value).toBe("")
})
