import { beforeEach, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { getSizeMetadata } from "@/api/items"
import { useItemSizesStore } from "./item-sizes"

vi.mock("@/api/items", () => ({ getSizeMetadata: vi.fn() }))
beforeEach(() => { setActivePinia(createPinia()); vi.clearAllMocks() })

it("shares one metadata request across items and keeps disabled historical headers", async () => {
	const data = { size_types: { Kids: [{ slot: "size1", label: "45 cm", show: false }] }, size_ranges: { Kids: { size_type: "Kids", sizes: ["45 cm"] } } }
	getSizeMetadata.mockResolvedValue(data)
	const store = useItemSizesStore()
	await Promise.all([store.ensureLoaded(), store.ensureLoaded()])
	await store.ensureLoaded()
	expect(getSizeMetadata).toHaveBeenCalledTimes(1)
	expect(store.withSizes({ groups: [], dispatch: { groups: [] } }).dispatch.size_types.Kids[0]).toEqual({ slot: "size1", label: "45 cm", show: true })
	expect(data.size_types.Kids[0].show).toBe(false)
	expect(store.metadata.size_ranges.Kids.sizes).toEqual(["45 cm"])
})

it("allows a failed load to be retried", async () => {
	getSizeMetadata.mockRejectedValueOnce(new Error("Unavailable")).mockResolvedValueOnce({ size_types: {}, size_ranges: {} })
	const store = useItemSizesStore()
	await expect(store.ensureLoaded()).rejects.toThrow("Unavailable")
	await store.ensureLoaded()
	expect(getSizeMetadata).toHaveBeenCalledTimes(2)
})
