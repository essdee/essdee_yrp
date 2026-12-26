// @vitest-environment jsdom
import { describe, expect, it } from "vitest"
import { createApp, h, nextTick, ref } from "vue"
import DateInput from "./DateInput.vue"
import { DATE_RANGE } from "@/components/return-goods/form"
import { shiftToday } from "@/config/reports/dates"

async function mount(props) {
	const model = ref(props.modelValue ?? "")
	const root = document.createElement("div")
	document.body.append(root)
	createApp({ render: () => h(DateInput, { ...props, modelValue: model.value, "onUpdate:modelValue": (value) => (model.value = value) }) }).mount(root)
	await nextTick()
	return { root, model }
}

describe("DateInput", () => {
	it("shows a stored ISO date as DD-MM-YYYY segments", async () => {
		const { root } = await mount({ label: "Received Date", modelValue: "2026-10-05" })
		expect(root.textContent.replace(/\s/g, "")).toContain("05-10-2026")
	})

	it("limits a return date to a year back through today", () => {
		expect(DATE_RANGE()).toEqual({ min: shiftToday({ years: -1 }), max: shiftToday() })
	})
})
