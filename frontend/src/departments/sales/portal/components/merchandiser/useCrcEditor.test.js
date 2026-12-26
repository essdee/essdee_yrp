import { beforeEach, describe, expect, it, vi } from "vitest"

const api = vi.hoisted(() => ({ getCuttingRatio: vi.fn(), getCuttingRatioSource: vi.fn(), getFinalCuttingRatios: vi.fn(), saveCuttingRatio: vi.fn() }))
vi.mock("@/api/merchandiser", () => api)

const { useCrcEditor } = await import("./useCrcEditor")

const DETAIL = { attributes: ["Colour"], primary_attribute: "Size", attribute_values: { Colour: ["Black", "White"], Size: ["S", "M"] }, pieces_per_box: 10 }
const SAVED = {
	name: "CRC-00001",
	modified: "2026-04-01 10:00:00.123",
	item: "Trunk",
	start_date: "2026-01-01",
	end_date: "2026-03-31",
	lot: "L9",
	calculation_based_on: "Sales",
	plan_qty: 100,
	manually_rounded: 1,
	is_final_ratio: 1,
	comments: "ok",
	last_updated_at: "2026-04-01 10:00:00",
	item_detail: DETAIL,
	rows: [{ attributes: ["Black"], sales_ratio: { S: 8, M: 2 }, manually_rounded: { S: 999, M: 0 }, children: [{ lot: "UP", qty: { S: 4, M: 0 } }] }],
}
const source = (sales) => ({ item_detail: DETAIL, rows: [{ attributes: ["Black"], sales_ratio: sales, current_order: {}, stock: { S: 1, M: 1 }, order_received: {} }] })

describe("useCrcEditor (Fusion)", () => {
	beforeEach(() => Object.values(api).forEach((mock) => mock.mockReset()))

	it("loads a saved ratio without resetting its manual figures, children only on their row", async () => {
		api.getCuttingRatio.mockResolvedValue(SAVED)
		const editor = useCrcEditor()
		await editor.load("CRC-00001")
		expect(editor.header).toMatchObject({ item: "Trunk", lot: "L9", is_manually_round: true, is_final_ratio: true, plan_qty: 100, pcs_per_box: 10 })
		expect(editor.crc.manually_rounded[0].qty.S).toBe(999)
		expect(editor.crc.stock_pcs[0].childrens).toMatchObject([{ lot: "UP", qty: { S: 4, M: 0 } }])
		expect(editor.crc.stock_pcs[1].childrens).toEqual([])
		expect(editor.hasTable.value).toBe(true)
	})

	it("refresh keeps under-process stock and resets the manual matrix only when the raw ratio changes", async () => {
		api.getCuttingRatio.mockResolvedValue(SAVED)
		const editor = useCrcEditor()
		await editor.load("CRC-00001")
		api.getCuttingRatioSource.mockResolvedValue(source({ S: 8, M: 2 }))
		await editor.fetchSource({ keepInputs: true })
		expect(editor.crc.stock_pcs[0].childrens[0].lot).toBe("UP")
		const raw = JSON.stringify(editor.crc.cutting_ratio)
		api.getCuttingRatioSource.mockResolvedValue(source({ S: 1, M: 9 }))
		await editor.fetchSource({ keepInputs: true })
		expect(JSON.stringify(editor.crc.cutting_ratio)).not.toBe(raw)
		expect(editor.crc.manually_rounded).toEqual(editor.crc.cutting_ratio_rounded_100)
		expect(api.getCuttingRatioSource).toHaveBeenLastCalledWith({ item: "Trunk", start_date: "2026-01-01", end_date: "2026-03-31" })
	})

	it("saves the header, the final flag and each combination's rows", async () => {
		api.getCuttingRatio.mockResolvedValue(SAVED)
		api.saveCuttingRatio.mockResolvedValue({ name: "CRC-00001" })
		const editor = useCrcEditor()
		await editor.load("CRC-00001")
		await editor.save()
		const values = api.saveCuttingRatio.mock.calls[0][0]
		expect(values).toMatchObject({ name: "CRC-00001", modified: "2026-04-01 10:00:00.123", item: "Trunk", lot: "L9", is_final_ratio: 1, manually_rounded: 1, plan_qty: 100, last_updated_at: "2026-04-01 10:00:00" })
		expect(values.rows).toHaveLength(2)
		expect(values.rows[0]).toMatchObject({ attributes: ["Black"], manually_rounded: { S: 999, M: 0 }, children: [{ lot: "UP" }] })
		expect(editor.isDirty.value).toBe(false)
	})

	it("figures fetched for another item or period are stale until fetched again", async () => {
		api.getCuttingRatio.mockResolvedValue(SAVED)
		const editor = useCrcEditor()
		await editor.load("CRC-00001")
		expect(editor.isStale.value).toBe(false)
		editor.header.end_date = "2026-04-30"
		expect(editor.isStale.value).toBe(true)
		api.getCuttingRatioSource.mockResolvedValue(source({ S: 8, M: 2 }))
		await editor.fetchSource({ keepInputs: true })
		expect(editor.isStale.value).toBe(false)
	})

	it("turning Manually Round on copies the rounded output into all-zero rows only", async () => {
		api.getCuttingRatio.mockResolvedValue({ ...SAVED, manually_rounded: 0 })
		const editor = useCrcEditor()
		await editor.load("CRC-00001")
		editor.setManuallyRound(true)
		expect(editor.crc.manually_rounded[0].qty.S).toBe(999)
		expect(editor.crc.manually_rounded[1]).toEqual(editor.crc.cutting_ratio_rounded_100[1])
	})
})
