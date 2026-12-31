// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"
import { createEwaybillLoader } from "./invoice"
import { sanitizePrintHtml } from "@/utils/html-sanitizer"
import { MIN_SCALE, buildPrintDocument, clampScale, getFitScale, getPageWidth, isLandscape, wrapPrintPage } from "./print"

describe("print preview", () => {
	it("uses the legacy page widths and zoom bounds", () => {
		expect(getPageWidth('<div class="print-format landscape">')).toBe(1180)
		expect(getPageWidth('<div class="print-format">')).toBe(960)
		expect(isLandscape(null)).toBe(false)
		expect([clampScale(0.1), clampScale(2), clampScale(0.75)]).toEqual([0.55, 1.5, 0.75])
		expect(getFitScale(992, 960)).toBe(1)
		expect(getFitScale(390, 960)).toBe(0.38)
	})

	it("strips scripts, frames and inline handlers before rendering", () => {
		const html = '<p onclick="steal()">A</p><script>alert(1)</script><iframe src="x"></iframe><a href="javascript:alert(1)">b</a><img src=x onerror=alert(1)>'
		const clean = sanitizePrintHtml(html)
		expect(clean).not.toMatch(/script|iframe|onclick|onerror|javascript:/i)
		expect(clean).toContain("<p>A</p>")
		const page = buildPrintDocument(html, "body{color:red}</style><script>x()</script>")
		expect(page.startsWith("<!doctype html>")).toBe(true)
		expect(page).not.toMatch(/<script/i)
		expect(page).toContain("background:#fff")
		expect(buildPrintDocument("", "", "/assets/frappe/dist/css/print.bundle.X1.css")).toContain('<link rel="stylesheet" href="/assets/frappe/dist/css/print.bundle.X1.css">')
		expect(buildPrintDocument("", "", 'https://evil.example/x.css"><script>')).not.toContain("<link")
	})
})

describe("e-Waybill preview identity", () => {
	it("loads the preview from the partner API by packing slip", async () => {
		const fetchPreview = vi.fn(async () => ({ html: "<p>E</p>", style: "s" }))
		const ewaybill = createEwaybillLoader(fetchPreview)
		expect(await ewaybill.load("PS-A", "EWB-1")).toBe(true)
		expect(fetchPreview).toHaveBeenCalledWith("PS-A")
		expect(ewaybill.preview.value).toEqual({ name: "EWB-1", html: "<p>E</p>", style: "s" })
	})

	it("reuses the cached print for the same e-Waybill and fetches again for a re-issued one", async () => {
		const fetchPreview = vi.fn(async () => ({ html: `<p>${fetchPreview.mock.calls.length}</p>`, style: "" }))
		const ewaybill = createEwaybillLoader(fetchPreview)
		await ewaybill.load("PS-A", "EWB-1")
		await ewaybill.load("PS-A", "EWB-1")
		expect(fetchPreview).toHaveBeenCalledTimes(1)
		await ewaybill.load("PS-A", "EWB-2")
		expect(fetchPreview).toHaveBeenCalledTimes(2)
		expect(ewaybill.preview.value).toEqual({ name: "EWB-2", html: "<p>2</p>", style: "" })
	})

	it("ignores a late response for the previous invoice's e-Waybill", async () => {
		const pending = {}
		const fetchPreview = vi.fn((name) => new Promise((resolve) => (pending[name] = resolve)))
		const ewaybill = createEwaybillLoader(fetchPreview)
		const first = ewaybill.load("PS-A", "EWB-A")
		ewaybill.reset()
		const second = ewaybill.load("PS-B", "EWB-B")
		pending["PS-B"]({ html: "<p>B</p>", style: "" })
		await second
		pending["PS-A"]({ html: "<p>A</p>", style: "" })
		await first
		expect(ewaybill.preview.value).toEqual({ name: "EWB-B", html: "<p>B</p>", style: "" })
	})

	it("clears the preview on reset and reports a failed load", async () => {
		const ewaybill = createEwaybillLoader(vi.fn(async () => Promise.reject(new Error("403"))))
		expect(await ewaybill.load("PS-A", "EWB-A")).toBe(false)
		ewaybill.reset()
		expect(ewaybill.preview.value).toBe(null)
	})
})

it("fits portrait and landscape pages inside a 390px mobile viewport", () => {
	for (const width of [960, 1180]) {
		expect(getFitScale(390, width) * width).toBeLessThanOrEqual(374)
		expect(getFitScale(390, width)).toBeLessThan(MIN_SCALE)
	}
})

it("wraps the print in Frappe's page so its padding applies, once", () => {
	expect(wrapPrintPage("<p>A</p>")).toBe('<div class="print-format"><p>A</p></div>')
	expect(wrapPrintPage('<div class="print-format landscape"><p>A</p></div>')).toBe('<div class="print-format landscape"><p>A</p></div>')
	expect(buildPrintDocument("<p>A</p>")).toContain('<body><div class="print-format"><p>A</p></div></body>')
})
