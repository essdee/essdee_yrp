import { describe, expect, it } from "vitest"
import { createSSRApp } from "vue"
import { renderToString } from "@vue/server-renderer"
import CrcRatioGrid from "./CrcRatioGrid.vue"
import CrcScreenshotView from "./CrcScreenshotView.vue"
import ItemSizeGrid from "../detail/grid/ItemSizeGrid.vue"
import cases from "../../../../essdee_yrp_partner/tests/fixtures/cutting_ratio_legacy.json"
import { applyChildren, applyRows, createCrc, getOutputGrid, getOutputRows, recomputeRowValues, SAVED_KEYS } from "./crc"

describe("saved legacy cutting calculations", () => {
	for (const testCase of cases) {
		it(`${testCase.name}: ${testCase.calculation_based_on}, including excess stock redistribution`, () => {
			const detail = { attributes: [], primary_attribute: "Size", attribute_values: { Size: testCase.sizes }, combinations: [[]], pieces_per_box: testCase.pieces_per_box }
			const crc = createCrc(detail)
			applyRows(crc, testCase.rows, SAVED_KEYS)
			applyChildren(crc, testCase.rows)
			const header = { ...testCase, pcs_per_box: testCase.pieces_per_box, is_manually_round: Boolean(testCase.manually_rounded) }
			recomputeRowValues(crc, header, 0)
			expect(crc.cutting_ratio[0].qty).toEqual(testCase.expected_raw)
			expect(getOutputRows(crc, header)).toHaveLength(1)
			expect(getOutputRows(crc, header)[0].qty).toEqual(testCase.expected)
			// New creation uses these same source values; saving/reloading must not change the result.
			header.is_manually_round = true
			expect(getOutputRows(crc, header)[0].qty).toEqual(testCase.rows[0].manually_rounded)
		})
	}

	it("uses the item's actual sizes in final output, retaining zero-sized cells", () => {
		const detail = { attributes: [], primary_attribute: "Size", attribute_values: { Size: ["S", "M"] }, size_type: "Adult", size_types: { Adult: [{ slot: "size1", label: "S" }, { slot: "size2", label: "M" }] } }
		const grid = getOutputGrid(detail, [{ attributes: [], qty: { S: 0, M: 200 } }], "Test Pack")
		expect(grid.size_types).toEqual({})
		expect(grid.groups).toEqual([{ key: "0", product_name: "Test Pack", size_type: null, attributes: {}, primary_attribute_values: ["S", "M"], qty: { S: 0, M: 200 } }])
	})

	it("renders only the five item sizes even when its size range has ten slots", async () => {
		const sizes = ["80 cm", "85 cm", "90 cm", "95 cm", "100 cm"]
		const allSizes = ["75 cm", ...sizes, "105 cm", "110 cm", "115 cm", "120 cm"]
		const detail = { attributes: [], primary_attribute: "Size", attribute_values: { Size: sizes }, size_type: "75 - 120", size_types: { "75 - 120": allSizes.map((label, index) => ({ slot: `size${index + 1}`, label })) } }
		const grid = getOutputGrid(detail, [{ attributes: [], qty: Object.fromEntries(sizes.map((size) => [size, 0])) }], "Test Pack")
		const html = await renderToString(createSSRApp(ItemSizeGrid, { grid, sortable: false }))
		for (const size of sizes) expect(html).toContain(size)
		for (const size of allSizes.filter((size) => !sizes.includes(size))) expect(html).not.toContain(size)
	})
})


it("keeps the editor size type and the legacy screenshot without an added unit caption", async () => {
	const itemDetail = { attributes: [], primary_attribute: "Size", attribute_values: { Size: ["S", "M"] }, combinations: [[]], size_type: "Adult" }
	const crc = createCrc(itemDetail)
	crc.cutting_ratio_rounded_100[0].qty = { S: 200, M: 0 }
	crc.cutting_ratio_rounded_100[0].total = 200
	for (const component of [CrcRatioGrid, CrcScreenshotView]) {
		const html = await renderToString(createSSRApp(component, { itemDetail, crc, header: { item: "Test Pack", calculation_based_on: "Sales" } }))
		if (component === CrcRatioGrid) expect(html).toContain("Adult")
		else expect(html).not.toContain("<caption")
		expect(html).toContain("200")
		expect(html).not.toContain("Loose Piece")
	}
})
