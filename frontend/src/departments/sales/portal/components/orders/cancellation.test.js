import { createPinia, setActivePinia } from "pinia"
import { describe, expect, it } from "vitest"
import { listConfigs } from "@/config/lists"
import { useBootStore } from "@/stores/boot"
import { ORDER_CANCELLATION_REASONS, getBulkCancelMessage, getCancelFormError } from "./cancellation"

describe("order cancellation forms", () => {
	it("checks the reason, then the comments, with Fusion's toasts", () => {
		const message = "Enter the cancellation details before raising the request."
		expect(getCancelFormError({ reason: "", comments: "x" }, message)).toEqual(["Reason required", "Select a cancellation reason."])
		expect(getCancelFormError({ reason: "Other", comments: "  " }, message)).toEqual(["Comments required", message])
		expect(getCancelFormError({ reason: "Other", comments: "late" }, message)).toBe(null)
	})

	it("offers Fusion's seven reasons in order", () => {
		expect(ORDER_CANCELLATION_REASONS).toHaveLength(7)
		expect(ORDER_CANCELLATION_REASONS[3]).toBe("Size ratio adjustment/ Carton adjustment")
	})

	it("selects Pending Orders rows only for the bulk cancel policy", () => {
		setActivePinia(createPinia())
		const { selectable } = listConfigs.orders
		expect(selectable("pending")).toBe(false)
		useBootStore().policy = ["components.orderActions.bulkCancel"]
		expect([selectable("pending"), selectable("all"), selectable("draft")]).toEqual([true, false, false])
	})

	it("counts added orders and names the skipped ones in the bulk cancel toast", () => {
		expect(getBulkCancelMessage(["A", "B"], [])).toBe("2 pending orders were added.")
		expect(getBulkCancelMessage(["A", "B", "C"], ["B", "C"])).toBe("1 pending orders were added. Skipped (nothing to cancel): B, C.")
	})
})
