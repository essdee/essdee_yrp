// @vitest-environment jsdom
import { describe, expect, it } from "vitest"
import { createApp, h, nextTick, ref } from "vue"
import DateInput from "./DateInput.vue"
import { DATE_RANGE } from "@/components/return-goods/form"
import { shiftToday } from "@/config/reports/dates"
import { setPortalContainer } from "@/utils/portal-target"

async function mount(props) {
	const model = ref(props.modelValue ?? "")
	const root = document.createElement("div")
	document.body.append(root)
	const app = createApp({ render: () => h(DateInput, { ...props, modelValue: model.value, "onUpdate:modelValue": (value) => (model.value = value) }) })
	app.mount(root)
	await nextTick()
	return { root, model, app }
}

describe("DateInput", () => {
	it("shows a stored ISO date as DD-MM-YYYY segments", async () => {
		const { root, app } = await mount({ label: "Received Date", modelValue: "2026-10-05" })
		expect(root.textContent.replace(/\s/g, "")).toContain("05-10-2026")
		app.unmount()
		root.remove()
	})

	it("limits a return date to a year back through today", () => {
		expect(DATE_RANGE()).toEqual({ min: shiftToday({ years: -1 }), max: shiftToday() })
	})

	it("renders its calendar popup inside the scoped sales portal container", async () => {
		const container = document.createElement("div")
		container.className = "sales-portal"
		document.body.append(container)
		setPortalContainer(container)
		const { root, app } = await mount({ label: "LR Date", modelValue: "2026-10-05" })
		try {
			const trigger = root.querySelector('button[aria-label="Open calendar"]')
			expect(trigger).not.toBeNull()
			trigger.click()
			await nextTick()
			await nextTick()
			expect(container.querySelector('[role="application"], [role="grid"]')).not.toBeNull()
		} finally {
			app.unmount()
			root.remove()
			setPortalContainer(null)
			container.remove()
		}
	})
})
