// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createPinia } from "pinia"
import { createApp, h, nextTick } from "vue"
import { deleteSampleCount, saveSampleCount } from "@/api/audit"
import AuditSampleCount from "./AuditSampleCount.vue"

vi.mock("@/api/audit", () => ({ saveSampleCount: vi.fn(), deleteSampleCount: vi.fn() }))
vi.mock("@/components/ui/LinkInput.vue", () => ({
	default: {
		props: ["modelValue", "doctype"],
		emits: ["update:modelValue"],
		setup: (props, { emit }) => () => h("input", { value: props.modelValue, "data-doctype": props.doctype, onInput: (event) => emit("update:modelValue", event.target.value) }),
	},
}))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => (props.open === false ? null : h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()])) },
}))

const ROWS = [
	{ no: 1, name: "SC-1", lot_number: "LOT-1", item_description: "Shirt 40", uom: "Nos", system_qty: 20, physical_qty: 18, variance: -2, remarks: "Two in rework" },
	{ no: 2, name: "SC-2", lot_number: "", item_description: "Trouser 32", uom: "", system_qty: 5, physical_qty: 5, variance: 0, remarks: "" },
	{ no: 3, name: "SC-3", lot_number: "", item_description: "Belt 30", uom: "", system_qty: 0, physical_qty: 3.12345, variance: 3.12345, remarks: "" },
]
let app, container
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}

async function render(props) {
	container = document.createElement("div")
	document.body.append(container)
	app = createApp({ render: () => h(AuditSampleCount, { audit: "IA-2026-11", supplier: "SUP-1", rows: ROWS, ...props }) }).use(createPinia())
	app.mount(container)
	await flush()
}

function type(selector, value) {
	const input = container.querySelector(`${selector} input, ${selector} textarea, input${selector}, textarea${selector}`)
	input.value = value
	input.dispatchEvent(new Event("input"))
}

const save = () => container.querySelector("[data-audit-sample-save]")

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("Audit sample count", () => {
	it("lists the rows with system, physical and the signed difference, read only without can-work", async () => {
		await render()
		const rows = [...container.querySelectorAll("[data-audit-sample-row]")]
		expect(container.querySelector("h2").textContent).toBe("Sample stock count")
		expect(rows.map((row) => row.querySelector("[data-audit-sample-qty]").textContent.replace(/\s+/g, " ").trim())).toEqual([
			"System 20 · Physical 18 · Difference -2",
			"System 5 · Physical 5 · Difference 0",
			"System 0 · Physical 3.12345 · Difference +3.123",
		])
		expect(rows[0].querySelector("[data-audit-sample-lot]").textContent).toBe("Lot LOT-1 · Nos")
		expect(rows[1].querySelector("[data-audit-sample-lot]")).toBeNull()
		expect(rows[0].querySelector("[data-audit-sample-remarks]").textContent).toBe("Two in rework")
		expect(container.querySelector("[data-audit-sample-add], [data-audit-sample-edit], [data-audit-sample-delete]")).toBeNull()
	})

	it("adds a row from the dialog once the item and the physical qty are given, with the lot and UOM links", async () => {
		const changed = vi.fn()
		await render({ canWork: true, onChanged: changed })
		container.querySelector("[data-audit-sample-add]").click()
		await nextTick()
		type("[data-audit-sample-item-input]", "Belt 34")
		await nextTick()
		expect(save().disabled).toBe(true)
		type("[data-audit-sample-physical-input]", "7")
		type("[data-audit-sample-lot-input]", "LOT-9")
		type("[data-audit-sample-uom-input]", "Box")
		await nextTick()
		expect(container.querySelector("input[data-audit-sample-lot-input]").dataset.doctype).toBe("SD YRP Lot")
		expect(container.querySelector("input[data-audit-sample-uom-input]").dataset.doctype).toBe("UOM")
		expect(save().disabled).toBe(false)
		saveSampleCount.mockResolvedValue([])
		save().click()
		await flush()
		expect(saveSampleCount).toHaveBeenCalledWith(
			"IA-2026-11",
			"SUP-1",
			{ name: null, lot_number: "LOT-9", item_description: "Belt 34", uom: "Box", physical_qty: 7, system_qty: "", remarks: "" },
			null,
		)
		expect(changed).toHaveBeenCalledTimes(1)
		expect(container.querySelector("[data-audit-sample-form]")).toBeNull()
	})

	it("edits a row and keeps the dialog open with the server message when the save is refused", async () => {
		await render({ canWork: true })
		container.querySelector("[data-audit-sample-row='SC-1'] [data-audit-sample-edit]").click()
		await nextTick()
		expect(container.querySelector("[data-audit-sample-physical-input] input, input[data-audit-sample-physical-input]").value).toBe("18")
		type("[data-audit-sample-physical-input]", "20")
		saveSampleCount.mockRejectedValue(new Error("Location Tiruppur Unit is closed."))
		save().click()
		await flush()
		expect(saveSampleCount.mock.calls[0][2].physical_qty).toBe(20)
		expect(saveSampleCount.mock.calls[0][3]).toBe("SC-1")
		expect(container.querySelector("[data-audit-sample-error]").textContent).toBe("Location Tiruppur Unit is closed.")
	})

	it("deletes a row after confirming", async () => {
		const changed = vi.fn()
		await render({ canWork: true, onChanged: changed })
		container.querySelector("[data-audit-sample-row='SC-2'] [data-audit-sample-delete]").click()
		await nextTick()
		expect(container.querySelector("[data-audit-sample-delete-message]").textContent).toContain("row 2, Trouser 32")
		deleteSampleCount.mockResolvedValue([])
		container.querySelector("[data-audit-sample-delete-confirm]").click()
		await flush()
		expect(deleteSampleCount).toHaveBeenCalledWith("IA-2026-11", "SUP-1", "SC-2")
		expect(changed).toHaveBeenCalledTimes(1)
	})
})
