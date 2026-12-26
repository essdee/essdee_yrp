// @vitest-environment jsdom
import { describe, expect, it } from "vitest"
import { createMemoryHistory, createRouter } from "vue-router"
import { routes } from "@/router/routes"
import { sanitizePrintHtml } from "@/utils/html-sanitizer"
import { decodeStoredHtml, getNewsLetterRoute } from "./news-letter"

const router = createRouter({ history: createMemoryHistory(), routes })
const sent = (location) => getNewsLetterRoute(router.resolve(location))

describe("news letter", () => {
	it("sends Fusion editor paths and targets in-tab prices at Masters", () => {
		const name = { name: "X 1" }
		expect([
			sent({ name: "order-new" }),
			sent({ name: "order-edit", params: name }),
			sent({ name: "stock-entries-detail", params: name }),
			sent({ name: "packing-slip-edit", params: name }),
			sent({ name: "packing-slip-cartons", params: name }),
			sent({ name: "merchandiser-new" }),
			sent({ name: "merchandiser-edit", params: name }),
			sent({ name: "masters", query: { tab: "prices" } }),
			sent({ name: "return-goods-create" }),
			sent({ name: "return-goods-edit", params: name }),
			sent({ name: "return-goods-detail", params: name }),
		]).toEqual([
			"/orders/new-order",
			"/orderedit/X%201",
			"/stock/X%201",
			"/edit-ps/X%201",
			"/edit-carton/X%201",
			"/merchandiser/new",
			"/merchandiser/X%201",
			"/masters",
			"/return_goods/create",
			"/return_goods/edit/X%201",
			"/return_goods/X%201",
		])
	})

	it("sends a dialog with no Fusion URL as its list page, and an unmoved page as itself", () => {
		expect(sent({ name: "cutting-ratios-detail", params: { name: "CRC-1" } })).toBe("/merchandiser")
		expect(sent({ name: "packing-slips-detail", params: { name: "PS-1" } })).toBe("/packing-slips")
		expect(sent({ name: "orders-detail", params: { name: "SO-1" } })).toBe("/orders/SO-1")
		expect(sent({ name: "masters", query: { tab: "customers" } })).toBe("/masters")
	})

	it("targets the page a redirect started from", () => {
		expect(getNewsLetterRoute({ path: "/masters", redirectedFrom: router.resolve("/return_goods/credit_note/RG-1") })).toBe(
			"/return_goods/credit_note/RG-1",
		)
	})

	it("decodes stored entities, and the sanitizer still drops scripts they hid", () => {
		expect(decodeStoredHtml("&lt;p&gt;Tom &amp; Jerry&#39;s &#x263A; &copy;&lt;/p&gt;")).toBe("<p>Tom & Jerry's ☺ &copy;</p>")
		expect(decodeStoredHtml(null)).toBe("")
		const html = sanitizePrintHtml(decodeStoredHtml('&lt;img src=x onerror="alert(1)"&gt;&lt;script&gt;alert(2)&lt;/script&gt;'))
		expect(html).toBe('<img src="x">')
	})

	it("removes a script that a route parameter carries into the description", () => {
		const fromRoute = "&lt;svg/onload=alert(document.cookie)&gt;&lt;a href=javascript:alert(1)&gt;x&lt;/a&gt;"
		const html = sanitizePrintHtml(decodeStoredHtml(`<p>Order ${fromRoute}</p><a href=javascript:alert(2)>y</a>`))
		expect(html).not.toMatch(/svg|onload|javascript:/i)
		expect(html).toContain("<p>Order ")
		expect(sanitizePrintHtml('<a href=javascript:alert(2) target="_blank">y</a>')).toBe('<a target="_blank" rel="noopener noreferrer">y</a>')
	})
})
