import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { useToastStore } from "./toast"

describe("toast store", () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		vi.useRealTimers()
	})

	it("shows the same failure text once even under another title", () => {
		const toast = useToastStore()
		toast.show({ title: "Error", message: "Customer is disabled", tone: "error" })
		toast.show({ title: "Save Failed", message: "Customer is disabled", tone: "error" })
		toast.show({ title: "Save Failed", message: "Price list missing", tone: "error" })
		expect(toast.toasts.map((item) => item.message)).toEqual(["Customer is disabled", "Price list missing"])
	})

	it("shows it again once dismissed and the dedupe window has passed", () => {
		vi.useFakeTimers()
		const toast = useToastStore()
		const id = toast.show({ title: "Copied", tone: "success" })
		toast.dismiss(id)
		expect(toast.show({ title: "Copied", tone: "success" })).toBeNull()
		vi.advanceTimersByTime(1500)
		expect(toast.show({ title: "Copied", tone: "success" })).not.toBeNull()
	})

	it("keeps errors up longer than notices", () => {
		const toast = useToastStore()
		toast.error("Failed", "x")
		toast.success("Saved", "y")
		expect(toast.toasts.map((item) => item.duration)).toEqual([15_000, 4000])
	})
})
