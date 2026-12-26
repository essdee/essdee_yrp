import { describe, expect, it, vi } from "vitest"
import { ref } from "vue"
import { flattenSuggestions, useTransportSuggestions } from "./transport"

describe("flattenSuggestions", () => {
	it("lists suggested, acknowledgement then blocked rows with their category", () => {
		const rows = flattenSuggestions({
			blocked: { 600001: [{ value: "C" }] },
			suggested: { 600001: [{ value: "A", very_important: true }] },
			acknowledgement: { 600001: [{ value: "B", sub_head: "ODA" }] },
		})
		expect(rows.map((row) => [row.value, row.category])).toEqual([
			["A", "suggested"],
			["B", "acknowledgement"],
			["C", "blocked"],
		])
	})

	it("reads the legacy high, mid and low keys", () => {
		expect(flattenSuggestions({ mid: { 1: [{ value: "X" }] } })).toEqual([{ value: "X", category: "acknowledgement" }])
	})
})

describe("useTransportSuggestions", () => {
	it("warns without a delivery address and loads nothing", async () => {
		const toast = { warn: vi.fn(), error: vi.fn() }
		const load = vi.fn()
		const state = useTransportSuggestions({ load, address: ref(""), transport: ref(""), toast })
		await state.open()
		expect(toast.warn).toHaveBeenCalledWith("Delivery Address Required", "Please Select The Delivery Address For Customer")
		expect(load).not.toHaveBeenCalled()
	})

	it("opens with the loaded rows and sets the chosen transport", async () => {
		const transport = ref("")
		const state = useTransportSuggestions({ load: async () => ({ suggested: { 1: [{ value: "A" }] } }), address: ref("Addr"), transport, toast: {} })
		await state.open()
		expect(state.isOpen.value).toBe(true)
		state.choose("A")
		expect([transport.value, state.isOpen.value]).toEqual(["A", false])
	})

	it("toasts a failed load", async () => {
		const toast = { error: vi.fn() }
		const state = useTransportSuggestions({ load: async () => Promise.reject(new Error("boom")), address: ref("Addr"), transport: ref(""), toast })
		await state.open()
		expect(toast.error).toHaveBeenCalledWith("Transport Suggestions Failed", "boom")
	})
})
