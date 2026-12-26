// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { productsList } from "@/config/lists/products"
import ListFilters from "./ListFilters.vue"

vi.mock("@/components/ui/Dialog.vue", () => ({ default: { props: ["open"], template: "<div v-if='open'><slot /><slot name='actions' /></div>" } }))
vi.mock("./FilterControl.vue", () => ({ default: { template: "<div />" } }))
let app
afterEach(() => { app?.unmount(); document.body.innerHTML = "" })
it("Clear preserves the dashboard period while clearing party and scheme filters", async () => {
	const root = document.createElement("div")
	document.body.append(root)
	const replace = vi.fn()
	app = createApp(ListFilters, {
		drawer: true,
		filters: [
			{ fieldname: "dates", type: "date-range", preserveOnClear: true, default: () => ["2026-10-13", "2026-10-20"] },
			{ fieldname: "customer", type: "link" },
			{ fieldname: "include_scheme_items", type: "check" },
		],
		values: { dates: ["2024-04-01", "2024-04-30"], customer: "GAYATRI HOSIERY", include_scheme_items: "1" },
		onReplace: replace,
	})
	app.mount(root)
	root.querySelector("[data-filter-button]").click()
	await nextTick()
	Array.from(root.querySelectorAll("button")).find((button) => button.textContent.trim() === "Clear").click()
	await nextTick()
	root.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
	expect(replace).toHaveBeenCalledWith({ dates: ["2024-04-01", "2024-04-30"] })
})

it.each([
	["Items", productsList, false],
	["other drawers", {}, true],
])("%s clears only when its configured apply step runs", async (_label, config, applies) => {
	const root = document.createElement("div")
	document.body.append(root)
	const replace = vi.fn()
	app = createApp(ListFilters, {
		drawer: true,
		clearApplies: config.clearFiltersApplies !== false,
		filters: [
			{ fieldname: "tags", type: "multi-link" },
			{ fieldname: "disabled", type: "select", default: "Enabled" },
		],
		values: { tags: ["Local catalogue"], disabled: "Enabled" },
		onReplace: replace,
	})
	app.mount(root)
	root.querySelector("[data-filter-button]").click()
	await nextTick()
	Array.from(root.querySelectorAll("button")).find((button) => button.textContent.trim() === "Clear").click()
	await nextTick()
	if (!applies) {
		expect(replace).not.toHaveBeenCalled()
		expect(root.querySelector("form")).not.toBeNull()
		root.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
		await nextTick()
	}
	expect(replace).toHaveBeenCalledExactlyOnceWith({ disabled: "Enabled" })
	expect(root.querySelector("form")).toBeNull()
})
