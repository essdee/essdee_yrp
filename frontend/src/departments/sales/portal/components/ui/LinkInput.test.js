// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick, reactive } from "vue"
import { createPinia, setActivePinia } from "pinia"
import { call } from "@/api/client"
import { useBootStore } from "@/stores/boot"
import LinkInput from "./LinkInput.vue"

vi.mock("@/api/client", () => ({ call: vi.fn() }))

let app
const flush = async () => {
	await new Promise((resolve) => setTimeout(resolve))
	await nextTick()
}
afterEach(() => {
	app?.unmount()
	vi.clearAllMocks()
})

function mount(doctype, modelValue) {
	const pinia = createPinia()
	setActivePinia(pinia)
	useBootStore().linkTitleDoctypes = ["Sales Person"]
	const props = reactive({ doctype, modelValue })
	const root = document.createElement("div")
	app = createApp({ render: () => h(LinkInput, props) }).use(pinia)
	app.mount(root)
	return { props, input: () => root.querySelector("input") }
}

it("shows the title of a title doctype's value, and the value of others", async () => {
	call.mockResolvedValue("Amit Kumar")
	const person = mount("Sales Person", "SP-L1")
	await flush()
	expect(person.input().value).toBe("Amit Kumar")
	expect(call).toHaveBeenCalledWith("essdee_yrp_partner.api.common.get_link_title", { doctype: "Sales Person", value: "SP-L1" }, expect.anything())
	app.unmount()

	call.mockClear()
	const customer = mount("Customer", "CUST-1")
	await flush()
	expect(customer.input().value).toBe("CUST-1")
	expect(call).not.toHaveBeenCalled()
})

it("follows a new value with its title", async () => {
	call.mockResolvedValueOnce("Amit Kumar").mockResolvedValueOnce("Ravi Shankar")
	const person = mount("Sales Person", "SP-L2")
	await flush()
	person.props.modelValue = "SP-L3"
	await flush()
	expect(person.input().value).toBe("Ravi Shankar")
})
