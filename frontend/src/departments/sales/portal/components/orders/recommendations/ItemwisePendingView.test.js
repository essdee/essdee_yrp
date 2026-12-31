// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
vi.mock("vue-router", () => ({ useRouter: () => ({ push: vi.fn() }) }))
vi.mock("@/permissions", () => ({ can: () => true }))
vi.mock("@/stores/recommendations", () => ({ useRecommendationsStore: () => ({ accept: vi.fn() }) }))
vi.mock("@/components/report/useReportQuery", () => ({ useReportQuery: () => ({ filters: { warehouse: ["S-0167"] } }) }))
vi.mock("./RecommendationQueue.vue", () => ({ default: { props: ["warehouses"], template: '<div data-queue :data-warehouses="warehouses.join()" />' } }))
vi.mock("@/components/report/RunReportView.vue", () => ({ default: { template: '<section data-run-report><div data-report-lead><slot name="lead" /></div></section>' } }))
let app
afterEach(() => app?.unmount())

it("shows the Pending / Recommendations switch in the report's lead row, and above the queue", async () => {
	app = createApp((await import("./ItemwisePendingView.vue")).default, { config: { key: "itemwise-pending" } })
	const root = document.createElement("div"); app.mount(root)
	expect(root.querySelector("[data-report-lead] [role=tablist]").textContent).toBe("PendingRecommendations")
	root.querySelectorAll("[role=tab]")[1].click()
	await nextTick()
	expect(root.querySelector("[data-run-report]")).toBeNull()
	expect(root.querySelector("[role=tablist] + div [data-queue]")).not.toBeNull()
	expect(root.querySelector("[data-queue]").dataset.warehouses).toBe("S-0167")
	expect(root.querySelector("[aria-selected=true]").textContent).toBe("Recommendations")
})
