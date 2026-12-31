import { describe, expect, it } from "vitest"
import { createSSRApp } from "vue"
import { renderToString } from "vue/server-renderer"
import { createPinia } from "pinia"
import DocumentHeader from "./DocumentHeader.vue"
import DocumentTable from "./DocumentTable.vue"

const packingSlipColumns = [
	{ fieldname: "name", label: "Packing Slip", type: "data" },
	{ fieldname: "package", label: "Package", type: "data", format: (_, row) => `${row.package_type} × ${row.package_count}` },
	{ fieldname: "status", label: "Status", type: "status", colors: { Packed: "blue" } },
]

function render(component, props) {
	const app = createSSRApp(component, props)
	app.use(createPinia())
	return renderToString(app)
}

describe("document header", () => {
	it("renders reference rows, links and the cancelled strike-through", async () => {
		const html = await render(DocumentHeader, {
			title: "Delivery Note",
			cancelled: true,
			rows: [
				{ label: "Delivery Note No", value: "DN-1" },
				{ label: "Transport", value: "" },
				{ label: "Order Sheet Nos", links: [{ label: "SO-1", open: () => {} }] },
			],
		})
		expect(html).toContain("Deliver To")
		expect(html).toContain("Delivery Note No:")
		expect(html).toContain("--")
		expect(html).toMatch(/<button[^>]*>\s*SO-1\s*<\/button>/)
		expect(html).toContain("line-through")
		expect(html).toContain("Cancelled")
	})
})

describe("document table", () => {
	it("shows the empty text or one row per document with status pills", async () => {
		expect(await render(DocumentTable, { title: "Packing Slips", columns: packingSlipColumns, rows: [], emptyText: "No packing slips" })).toContain("No packing slips")
		const html = await render(DocumentTable, {
			title: "Packing Slips",
			columns: packingSlipColumns,
			rows: [{ name: "PS-1", status: "Packed", package_type: "Box", package_count: 2, posting_date: "2026-10-06" }],
			emptyText: "No packing slips",
		})
		expect(html).toContain("Box × 2")
		expect(html).toContain('data-indicator="blue"')
		expect(html.match(/data-document-row/g)).toHaveLength(1)
	})
})
