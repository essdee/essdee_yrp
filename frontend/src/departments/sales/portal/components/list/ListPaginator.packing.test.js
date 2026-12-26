// @vitest-environment jsdom
import { createApp } from "vue"
import { expect, it } from "vitest"
import ListPaginator from "./ListPaginator.vue"

it("keeps Next available beyond a capped packing count and requests the real next page", () => {
	const pages = []
	const root = document.createElement("div")
	document.body.append(root)
	const app = createApp(ListPaginator, {
		page: 44,
		pageLength: 200,
		shown: 193,
		total: 500,
		isApproximate: true,
		countBounded: true,
		"onUpdate:page": (page) => pages.push(page),
	})
	try {
		app.mount(root)
		expect(root.textContent).toContain("500-500 of 500+")
		expect(root.textContent).toContain("/ 3+")
		expect(root.querySelector('input[type="number"]').hasAttribute("max")).toBe(false)
		expect(root.querySelector('[aria-label="Last page"]').disabled).toBe(true)
		const next = root.querySelector('[aria-label="Next page"]')
		expect(next.disabled).toBe(false)
		next.click()
		expect(pages).toEqual([45])
	} finally {
		app.unmount()
		root.remove()
	}
})
