import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { useToastStore } from "@/stores/toast"
import { FrappeError, networkError } from "./errors"
import { getErrorToast, installErrorToasts, notifyError } from "./notify"

describe("error toasts", () => {
	beforeEach(() => setActivePinia(createPinia()))

	it("names each kind of failure like Fusion", () => {
		const cases = [
			[new FrappeError("Bad", { status: 417, excType: "ValidationError" }), "Unable to continue", "warning"],
			[new FrappeError("No", { status: 403, excType: "PermissionError" }), "Access denied", "warning"],
			[new FrappeError("Gone", { status: 404, excType: "DoesNotExistError" }), "Record not found", "warning"],
			[new FrappeError("Changed", { status: 409, excType: "TimestampMismatchError" }), "Update conflict", "warning"],
			[new FrappeError("Boom", { status: 500 }), "Server error", "error"],
			[networkError("network"), "You are offline", "error"],
			[networkError("timeout"), "Request timed out", "error"],
			[new TypeError("x is undefined"), "Unexpected error", "error"],
		]
		for (const [error, title, tone] of cases) expect(getErrorToast(error)).toMatchObject({ title, tone })
		expect(getErrorToast(new FrappeError("Boom", { status: 500 })).action.label).toBe("Copy details")
	})

	it("toasts one error once, however many places report it", () => {
		const error = new FrappeError("Bad", { status: 417, excType: "ValidationError" })
		notifyError(error)
		notifyError(error)
		expect(useToastStore().toasts).toHaveLength(1)
	})

	it("skips aborts and CSRF retries", () => {
		notifyError(new DOMException("Aborted", "AbortError"))
		notifyError(new FrappeError("csrf", { status: 400, excType: "CSRFTokenError" }))
		notifyError(undefined)
		expect(useToastStore().toasts).toHaveLength(0)
	})

	it("catches render errors and unhandled rejections", () => {
		const app = { config: {} }
		const target = new EventTarget()
		vi.spyOn(console, "error").mockImplementation(() => {})
		installErrorToasts(app, target)
		app.config.errorHandler(new Error("render failed"))
		const event = new Event("unhandledrejection")
		event.reason = new FrappeError("Boom", { status: 500 })
		target.dispatchEvent(event)
		expect(useToastStore().toasts.map((toast) => toast.message)).toEqual(["render failed", "Boom"])
	})
})
