// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest"
import { createApp, nextTick } from "vue"
import CollectionColumnsFilter from "./CollectionColumnsFilter.vue"
import { collectionFollowUpReport } from "@/config/reports/accounts"

let app
afterEach(() => { app?.unmount(); document.body.innerHTML = "" })
it("lets users remove a default ageing choice even with twelve selected columns", async () => {
	const root = document.createElement("div")
	document.body.append(root)
	let selected
	app = createApp(CollectionColumnsFilter, {
		values: { day_splitup: "30, 60, 90, 120, 150" },
		modelValue: collectionFollowUpReport.filters.find((filter) => filter.fieldname === "columns").default(),
		"onUpdate:modelValue": (value) => { selected = value },
	})
	app.mount(root)
	root.querySelector('[aria-label="Remove 0-30 Days"]').click()
	await nextTick()
	expect(selected).not.toContain("0-30 Days")
	expect(selected).toContain("Above 150 Days")
})
