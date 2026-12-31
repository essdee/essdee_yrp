// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { createApp, nextTick } from "vue"
import AllocationTable from "./AllocationTable.vue"

const statement = {
	total_commission: 9000,
	settled_amount: 0,
	agents: [
		{ supplier: "X", supplier_name: "Agent X", calculated_amount: 5000, allocated_amount: 5000, settled_amount: 0 },
		{ supplier: "Y", calculated_amount: 0, allocated_amount: 0, settled_amount: 0 },
	],
}
let app
let saved

function render(props) {
	saved = []
	const root = document.createElement("div")
	document.body.append(root)
	app = createApp(AllocationTable, { statement, ...props, onSave: (changes) => saved.push(changes) })
	app.mount(root)
	return root
}

async function type(input, value) {
	input.value = value
	input.dispatchEvent(new Event("input"))
	await nextTick()
}

const button = (root, label) => Array.from(root.querySelectorAll("button")).find((item) => item.textContent.trim() === label)

afterEach(() => { app?.unmount(); document.body.innerHTML = "" })

describe("AllocationTable", () => {
	it("shows the allocation read-only with the leftover and the total", () => {
		const root = render()
		expect(root.querySelectorAll("input")).toHaveLength(0)
		expect(root.querySelector("[data-unallocated]").textContent).toContain("₹4,000.00")
		expect(root.querySelector("[data-total]").textContent).toContain("₹9,000.00")
		expect(button(root, "Save Allocation")).toBeUndefined()
	})

	it("saves only changed amounts and refuses more than the total", async () => {
		const root = render({ editable: true })
		const [first, second] = root.querySelectorAll("input")
		await type(second, "4000")
		expect(root.querySelector("[data-unallocated]")).toBeNull()
		button(root, "Save Allocation").click()
		expect(saved).toEqual([{ Y: 4000 }])
		await type(first, "5000.01")
		expect(root.querySelector("[role=alert]").textContent).toContain("₹0.01 more than the total commission")
		expect(button(root, "Save Allocation").disabled).toBe(true)
		button(root, "Reset").click()
		await nextTick()
		expect(button(root, "Save Allocation")).toBeUndefined()
	})
})
