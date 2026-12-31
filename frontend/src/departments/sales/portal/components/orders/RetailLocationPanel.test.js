import { createSSRApp } from "vue"
import { renderToString } from "@vue/server-renderer"
import { describe, expect, it } from "vitest"
import RetailLocationPanel from "./RetailLocationPanel.vue"

describe("retail order posting location", () => {
	it("shows the attendance coordinates and location text", async () => {
		const html = await renderToString(createSSRApp(RetailLocationPanel, {
			postingDate: "2026-10-12 19:27:02",
			latitude: 25.6813121,
			longitude: 85.2163367,
			address: "Lat:25.6813121 Lon:85.2163367",
		}))
		expect(html).toContain("Lat:25.6813121 Lon:85.2163367")
		expect(html).toContain("Open map")
		expect(html).not.toContain("Address unavailable")
	})

	it("keeps the missing-location explanation when neither source captured a point", async () => {
		const html = await renderToString(createSSRApp(RetailLocationPanel))
		expect(html).toContain("Location was not captured for this visit.")
		expect(html).toContain("Address unavailable")
		expect(html).not.toContain("Open map")
	})
})
