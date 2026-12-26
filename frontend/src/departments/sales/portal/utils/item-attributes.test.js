import { describe, expect, it } from "vitest"
import { createSSRApp } from "vue"
import { renderToString } from "vue/server-renderer"
import { attributeSubtitle, displayAttributes, displayAttributeValues, isDisplayColumn } from "./item-attributes"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import PriceGrid from "@/components/masters/prices/PriceGrid.vue"
import CrcRatioGrid from "@/components/merchandiser/CrcRatioGrid.vue"
import CrcScreenshotView from "@/components/merchandiser/CrcScreenshotView.vue"
import { createCrc } from "@/components/merchandiser/crc"
import { toViewColumns } from "@/components/report/view"
import { getFallbackTables } from "@/components/detail/grid/grid"
import { getExportTable } from "@/components/stock/report"

const render = (component, props) => renderToString(createSSRApp(component, props))
const attributes = Object.freeze({ Stage: "Pack", Colour: "Red", Packaging: "Pack" })

describe("item attribute presentation", () => {
	it("hides Stage by name, never by its value, without mutating attributes", () => {
		expect(displayAttributes(attributes)).toEqual({ Colour: "Red", Packaging: "Pack" })
		expect(attributeSubtitle(attributes)).toBe("Red · Pack")
		expect(attributes.Stage).toBe("Pack")
		expect(attributeSubtitle({ " STAGE ": "Cut" })).toBe("")
		expect(attributeSubtitle(null)).toBe("")
	})

	it("keeps CRC tuple positions intact when the hidden attribute is in the middle", () => {
		const values = Object.freeze(["Red", "Pack", "Striped"])
		expect(displayAttributeValues(values, ["Colour", "Stage", "Pattern"])).toEqual(["Red", "Striped"])
		expect(values).toEqual(["Red", "Pack", "Striped"])
	})

	it.each(["Adult", null])("hides Stage in the shared %s item grid, retaining values and rows", async (sizeType) => {
		const group = { key: "vest", product_name: "ZZ Vest", size_type: sizeType, attributes: { Stage: "Pack", Colour: "Red" }, primary_attribute_values: ["S"], qty: { S: 7 }, uom: "Box" }
		const grid = { size_types: { Adult: [{ slot: "size1", label: "S", show: true }] }, groups: [group] }
		const html = await render(ItemSizeGrid, { grid, showTotal: true })
		expect(html).not.toMatch(/Stage|Pack/)
		expect(html).toContain("Red")
		expect(html).toContain("ZZ Vest")
		expect(html).toContain(">7<")
		expect(group.attributes.Stage).toBe("Pack")
	})

	it("does not merge data rows when hidden stages have equal visible attributes", () => {
		const rows = ["Pack", "Cut"].map((stage) => ({ group: { attributes: { Stage: stage, Colour: "Red" }, qty: { Quantity: 4 } } }))
		const [table] = getFallbackTables(rows)
		expect(table.attributes).toEqual(["Colour"])
		expect(table.rows).toEqual(rows)
	})

	it("hides Stage in stock exports while keeping quantity and real packing attributes", () => {
		const [row] = getExportTable([{ product_name: "ZZ Vest", attributes, qty: { S: 7 }, total: 7 }], []).rows
		expect(row.attributes).toBe("Colour: Red, Packaging: Pack")
		expect(row.total).toBe(7)
	})

	it("hides price subtitles but preserves cell identity", async () => {
		const row = { template: "ZZ Vest", item_name: "ZZ Vest", attributes: { Stage: "Pack", Colour: "Red" }, cells: [{ size: "S", rate: 125, item: "ZZ Vest-S", price_uom: "Box", uom_conversions: { Box: 1 } }] }
		const html = await render(PriceGrid, { groups: [{ size_range: "Adult", sizes: ["S"], templates: [row] }], edits: {} })
		expect(html).not.toMatch(/Stage|Pack/)
		expect(html).toContain("Red")
		expect(row.attributes.Stage).toBe("Pack")
	})

	it("hides Stage in cached report columns while retaining unrelated workflow stages", () => {
		const columns = [{ fieldname: "attribute_stage", label: "Stage" }, { fieldname: "attribute_colour", label: "Colour" }, { fieldname: "lot_stages", label: "Lot status" }]
		expect(toViewColumns(columns).map((column) => column.fieldname)).toEqual(["attribute_colour", "lot_stages"])
		expect(isDisplayColumn({ fieldname: "attribute_colour", hidden: true })).toBe(false)
	})

	it.each([CrcRatioGrid, CrcScreenshotView])("hides Stage in CRC presentation without changing calculation tuples", async (component) => {
		const itemDetail = { attributes: ["Colour", "Stage"], primary_attribute: "Size", attribute_values: { Colour: ["Red"], Stage: ["Pack"], Size: ["S"] } }
		const crc = createCrc(itemDetail)
		crc.sales_ratio[0].qty.S = 7
		const html = await render(component, { crc, itemDetail, header: { item: "ZZ Vest", is_manually_round: false } })
		expect(html).not.toMatch(/Stage|Pack/)
		expect(html).toContain("Red")
		expect(crc.sales_ratio[0].attributes).toEqual(["Red", "Pack"])
	})
})
