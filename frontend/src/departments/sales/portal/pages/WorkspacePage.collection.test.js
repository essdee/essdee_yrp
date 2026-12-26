// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { createMemoryHistory, createRouter } from "vue-router"
import WorkspacePage from "./WorkspacePage.vue"

vi.mock("@/permissions", () => ({ canAccessItem: () => true }))
vi.mock("@/components/list/ListView.vue", () => ({ default: { template: "<div />" } }))
vi.mock("@/components/report/ReportView.vue", () => ({ default: { template: "<div />" } }))
vi.mock("@/components/list/ListTabs.vue", () => ({ default: { props: ["tabs"], template: "<div><button v-for='tab in tabs' @click='$emit(\"update:modelValue\", tab.key)'>{{tab.label}}</button></div>" } }))
let app
afterEach(() => { app?.unmount(); document.body.innerHTML = "" })
it("returns to the collection URL with its filters after leaving the tab", async () => {
	const workspace = { key: "accounts", tabs: [
		{ key: "collection", label: "Collection", type: "report", report: {}, preserveHistory: true },
		{ key: "outstanding", label: "Outstanding", type: "report", report: {} },
	] }
	const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/accounts", name: "accounts", component: WorkspacePage, meta: { workspace } }] })
	await router.push({ name: "accounts", query: { tab: "collection", customers: "GAYATRI HOSIERY", day_splitup: "30,60" } })
	const root = document.createElement("div")
	document.body.append(root)
	app = createApp(WorkspacePage).use(router)
	app.mount(root)
	await nextTick()
	Array.from(root.querySelectorAll("button")).find((button) => button.textContent === "Outstanding").click()
	await new Promise((resolve) => setTimeout(resolve, 0))
	expect(router.currentRoute.value.query).toEqual({ tab: "outstanding" })
	router.back()
	await new Promise((resolve) => setTimeout(resolve, 0))
	expect(router.currentRoute.value.query).toEqual({ tab: "collection", customers: "GAYATRI HOSIERY", day_splitup: "30,60" })
})
