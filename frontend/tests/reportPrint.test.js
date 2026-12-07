import assert from "node:assert/strict"
import test from "node:test"
import { LANDSCAPE_WIDTH, PORTRAIT_WIDTH, buildPrintDocument, getPrintLayout } from "../src/components/reports/printElement.js"

test("a report prints portrait when it fits, landscape when wider and zooms out only past the landscape width", () => {
	assert.deepEqual(getPrintLayout(PORTRAIT_WIDTH), { orientation: "portrait", zoom: 1 })
	assert.deepEqual(getPrintLayout(PORTRAIT_WIDTH + 1), { orientation: "landscape", zoom: 1 })
	assert.deepEqual(getPrintLayout(LANDSCAPE_WIDTH * 2), { orientation: "landscape", zoom: 0.5 })
})

test("the print document is always light and carries the page styles, an A4 page rule, the escaped title and filters, and the report", () => {
	const html = buildPrintDocument({
		title: "Lot <Cut>", subtitle: "Lot: L-1, L-2", body: "<section>report</section>", styles: "<style>.a{}</style>",
		layout: { orientation: "landscape", zoom: 0.8 },
	})
	assert.match(html, /<html><head>/)
	assert.match(html, /<style>\.a\{\}<\/style>/)
	assert.match(html, /@page \{ size: A4 landscape; margin: 10mm; \}/)
	assert.match(html, /\.report-print \{ zoom: 0\.8; \}/)
	assert.match(html, /<h1 class="report-print__title">Lot &#60;Cut&#62;<\/h1><p class="report-print__subtitle">Lot: L-1, L-2<\/p><section>report<\/section>/)
	assert.match(html, /class="report-print report-capture-print"/)
})
