// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import ReportGeneratedAt from "./ReportGeneratedAt.vue"

let app
afterEach(() => {
	app?.unmount()
	vi.useRealTimers()
})

it("moves on with the local clock alone and shows the exact time on hover", async () => {
	vi.useFakeTimers()
	vi.setSystemTime(new Date(2026, 9, 15, 10, 4, 30))
	const fetch = vi.spyOn(globalThis, "fetch")
	const root = document.createElement("div")
	app = createApp({ render: () => h(ReportGeneratedAt, { at: "2026-10-15 10:00:00" }) })
	app.mount(root)
	const label = root.querySelector("[data-report-generated]")
	expect(label.textContent.trim()).toBe("Generated 4 minutes ago")
	expect(label.title).toBe("15-10-2026 10:00:00 AM")

	vi.advanceTimersByTime(60_000)
	await nextTick()
	expect(label.textContent.trim()).toBe("Generated 5 minutes ago")
	expect(fetch).not.toHaveBeenCalled()
})
