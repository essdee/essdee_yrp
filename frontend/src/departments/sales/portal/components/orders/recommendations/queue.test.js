// @vitest-environment jsdom
import { createPinia, setActivePinia } from "pinia"
import { describe, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import * as api from "@/api/recommendations"
import { useRecommendationsStore } from "@/stores/recommendations"
import queueSource from "./RecommendationQueue.vue?raw"
import { PAGE_LENGTH, getQueueFilters, loadQueue, tierTone } from "./queue"

vi.mock("@/api/recommendations", () => ({
	getRecommendations: vi.fn(async () => [{ name: "R1", customer: "C1", total_boxes: 5 }]),
	getRecommendationGrid: vi.fn(async () => ({ items: [], size_types: {} })),
	rebuildRecommendations: vi.fn(),
}))
vi.mock("./RecommendationGrid.vue", () => ({ default: { template: "<div />" } }))

describe("recommendation queue (Fusion PackingSlipRecommendationQueue)", () => {
	it("filters by the host's customers, sales partner and order type", () => {
		expect(getQueueFilters()).toEqual([])
		expect(getQueueFilters({ customers: ["C1"], salesPartner: "P", orderType: "Primary" })).toEqual([
			["customer", "in", ["C1"]],
			["sales_partner", "=", "P"],
			["order_type", "=", "Primary"],
		])
	})

	it("pages by 100 until a short page and stops at 500 rows", async () => {
		const page = (count) => Array.from({ length: count }, (_, index) => ({ name: index }))
		const short = vi.fn().mockResolvedValueOnce(page(PAGE_LENGTH)).mockResolvedValueOnce(page(3))
		expect(await loadQueue(short, [])).toHaveLength(103)
		expect(short.mock.calls.map((call) => call[1].start)).toEqual([0, 100])
		const endless = vi.fn().mockResolvedValue(page(PAGE_LENGTH))
		expect(await loadQueue(endless, [])).toHaveLength(500)
	})

	it("shows Recommend as success and Caution as warning, with Fusion's messages", () => {
		expect(tierTone("Recommend")).toBe("green")
		expect(tierTone("Caution")).toBe("orange")
		for (const text of [
			"Loading recommendations…",
			'"Could not load recommendations"',
			"No recommendations are currently available.",
			'"Rebuild queued", "Refresh recommendations in a moment."',
			'"Rebuild failed", requestError?.message || "Unable to queue recommendation rebuild"',
			'"Could not load this customer"',
			"boxes recommended",
			"Apply on Packing Slip",
		])
			expect(queueSource).toContain(text)
	})
})

it("asks for and applies recommendations over the filtered warehouses only", async () => {
	const pinia = createPinia()
	setActivePinia(pinia)
	const app = createApp((await import("./RecommendationQueue.vue")).default, { warehouses: ["S-0167", "S-0169"], canApply: true })
	app.use(pinia)
	const root = document.createElement("div")
	app.mount(root)
	await vi.waitFor(() => expect(root.textContent).toContain("Apply on Packing Slip"))
	expect(api.getRecommendations.mock.calls[0][1]).toMatchObject({ warehouses: ["S-0167", "S-0169"] })
	expect(api.getRecommendationGrid).toHaveBeenCalledWith("C1", ["S-0167", "S-0169"])
	;[...root.querySelectorAll("button")].find((button) => button.textContent.includes("Apply on Packing Slip")).click()
	await nextTick()
	expect(useRecommendationsStore().warehouses).toEqual(["S-0167", "S-0169"])
	app.unmount()
})
