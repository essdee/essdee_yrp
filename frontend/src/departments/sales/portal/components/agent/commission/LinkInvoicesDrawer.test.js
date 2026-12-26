// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick, reactive } from "vue"
import { getCommissionLinkableInvoices } from "@/api/agent"
import LinkInvoicesDrawer from "./LinkInvoicesDrawer.vue"

vi.mock("@/api/agent", () => ({ getCommissionLinkableInvoices: vi.fn() }))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => (props.open ? h("section", [slots.default?.(), slots.actions?.()]) : null) },
}))
/** A plain input in place of each filter control. */
const field = vi.hoisted(() => async (name) => {
	const { h: render } = await import("vue")
	return {
		default: {
			props: ["modelValue", "label"],
			emits: ["update:modelValue"],
			setup: (props, { emit }) => () => render("input", { name, value: props.modelValue, onInput: (event) => emit("update:modelValue", event.target.value) }),
		},
	}
})
vi.mock("@/components/ui/LinkInput.vue", () => field("supplier"))
vi.mock("@/components/ui/DateInput.vue", () => field("date"))
vi.mock("@/components/ui/Input.vue", () => field("search"))

const statement = {
	name: "CS-00001",
	agents: [{ supplier: "S1", supplier_name: "Agent One", allocated_amount: 5000, settled_amount: 1000 }],
}
const invoices = [
	{ name: "PINV-1", supplier: "S1", supplier_name: "Agent One", posting_date: "2031-10-02", bill_no: "B-1", base_net_total: 3000 },
	{ name: "PINV-2", supplier: "S1", supplier_name: "Agent One", posting_date: "2031-10-03", bill_no: "", base_net_total: 2000 },
]

let app, container, state
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}
const button = (label) => Array.from(container.querySelectorAll("button")).find((item) => item.textContent.trim().startsWith(label))
const box = (name) => container.querySelector(`input[type=checkbox][value=${name}]`)

async function render() {
	state = reactive({ open: true, linked: [] })
	container = document.createElement("div")
	document.body.append(container)
	app = createApp({
		render: () => h(LinkInvoicesDrawer, { statement, open: state.open, "onUpdate:open": (value) => (state.open = value), onLink: (names) => state.linked.push(names) }),
	})
	app.mount(container)
	await flush()
}

async function check(name) {
	box(name).click()
	await flush()
}

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("Link Purchase Invoices drawer", () => {
	it("lists nothing until the filters are applied, then the invoices found", async () => {
		getCommissionLinkableInvoices.mockResolvedValue(invoices)
		await render()
		expect(container.querySelector("[data-link-hint]")).toBeTruthy()
		expect(getCommissionLinkableInvoices).not.toHaveBeenCalled()
		const search = container.querySelector("input[name=search]")
		search.value = "B-1"
		search.dispatchEvent(new Event("input"))
		container.querySelector("[data-commission-link]").dispatchEvent(new Event("submit"))
		await flush()
		expect(getCommissionLinkableInvoices).toHaveBeenCalledWith("CS-00001", { supplier: "", from_date: "", to_date: "", search: "B-1" })
		expect(Array.from(container.querySelectorAll("li")).map((item) => item.textContent)).toEqual([expect.stringContaining("PINV-1"), expect.stringContaining("PINV-2")])
	})

	it("refuses a choice above the agent's balance and links one within it", async () => {
		getCommissionLinkableInvoices.mockResolvedValue(invoices)
		await render()
		container.querySelector("[data-commission-link]").dispatchEvent(new Event("submit"))
		await flush()
		await check("PINV-1")
		await check("PINV-2")
		expect(container.querySelector("[role=alert]").textContent).toContain("Agent One has ₹4,000.00 left to settle")
		expect(button("Link").disabled).toBe(true)
		await check("PINV-2")
		expect(container.querySelector("[role=alert]")).toBeNull()
		button("Link").click()
		expect(state.linked).toEqual([["PINV-1"]])
	})

	it("starts empty each time it opens", async () => {
		getCommissionLinkableInvoices.mockResolvedValue(invoices)
		await render()
		container.querySelector("[data-commission-link]").dispatchEvent(new Event("submit"))
		await flush()
		state.open = false
		await flush()
		state.open = true
		await flush()
		expect(container.querySelector("[data-link-hint]")).toBeTruthy()
		expect(container.querySelectorAll("li")).toHaveLength(0)
	})
})
