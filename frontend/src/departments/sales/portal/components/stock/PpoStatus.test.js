// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { createApp } from "vue"
import PpoStatus from "./PpoStatus.vue"

let app
afterEach(() => app?.unmount())

function mountStatus(chart) {
	app = createApp(PpoStatus, { config: {}, values: {}, result: { chart } })
	const root = document.createElement("div")
	app.mount(root)
	return root
}

describe("PPO & Lot Status", () => {
	it("lists each PPO with its link status and one stage pill per lot", () => {
		const wrapper = mountStatus({
			ppos: [
				{ ppo: "PPO-1", ppo_status: "Started", lot_link_status: "Linked", linked_lots: "LOT-1, LOT-2", lot_stages: "LOT-1 - Cutting, LOT-2 - Completed", projected: 1200, achieved: 400, pending: 800 },
				{ ppo: "PPO-2", ppo_status: "Not Started", lot_link_status: "Not Linked", linked_lots: "No lot linked", lot_stages: "", projected: 5, achieved: 0, pending: 5 },
			],
		})
		expect(wrapper.textContent).toContain("2 PPOs")
		const first = wrapper.querySelector("[data-ppo='PPO-1']")
		expect([...first.querySelectorAll("[data-indicator]")].map((pill) => [pill.textContent.trim(), pill.dataset.indicator])).toEqual([
			["Started", "green"],
			["Linked", "blue"],
			["LOT-1 · Cutting", "orange"],
			["LOT-2 · Completed", "green"],
		])
		expect(first.textContent).toContain("1,200")
		expect(wrapper.querySelector("[data-ppo='PPO-2']").textContent).toContain("No work order stage")
	})

	it("shows nothing without PPOs", () => {
		expect(mountStatus(null).querySelector("[data-ppo-status]")).toBeNull()
	})
})
