// @vitest-environment jsdom
import { expect, it, vi } from "vitest"
import { createPinia } from "pinia"
import { createApp, h, nextTick, ref } from "vue"
import { createMemoryHistory, createRouter, RouterView } from "vue-router"
import ListView from "@/components/list/ListView.vue"
import { validateListConfig } from "@/components/list/query"
import { productsList } from "./products"

vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))
vi.mock("@/composables/useMediaQuery", () => ({ useMediaQuery: () => ref(true) }))

async function flush() {
	for (let i = 0; i < 5; i++) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
}

it("keeps item serials continuous across filtered pages and resets on returning to page one", async () => {
	const api = vi.fn(({ start }) => Promise.resolve(
		Array.from({ length: start ? 11 : 50 }, (_, i) => ({ name: `Item ${start + i}`, item_name: `Item ${start + i}` })),
	))
	const config = validateListConfig({
		...productsList,
		tabs: [{ key: "all", label: "All", api, count: vi.fn().mockResolvedValue(61) }],
	})
	const router = createRouter({
		history: createMemoryHistory(),
		routes: [{ path: "/items", component: { render: () => h(ListView, { config, embedded: true }) }, meta: { list: { key: config.key } } }],
	})
	await router.push("/items")
	const header = document.createElement("div")
	header.setAttribute("data-workspace-header-slot", "")
	document.body.append(header)
	const root = document.createElement("div")
	const app = createApp({ render: () => h(RouterView) }).use(createPinia()).use(router)
	try {
		app.mount(root)
		await flush()
		root.querySelector('[aria-label="Next page"]').click()
		await flush()
		expect(api.mock.lastCall[0]).toEqual(expect.objectContaining({ start: 50, page_length: 50, filters: [["disabled", "=", 0]] }))
		const rows = root.querySelectorAll("tbody tr")
		expect(rows[0].querySelector("td").textContent.trim()).toBe("51")
		expect(rows[10].querySelector("td").textContent.trim()).toBe("61")
		expect(rows[0].textContent).toContain("Item 50")
		root.querySelector('[aria-label="First page"]').click()
		await flush()
		expect(root.querySelector("tbody td").textContent.trim()).toBe("1")
		expect(api.mock.lastCall[0].start).toBe(0)
	} finally {
		app.unmount()
		header.remove()
	}
})
