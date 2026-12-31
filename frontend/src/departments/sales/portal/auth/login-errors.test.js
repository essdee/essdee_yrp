import { beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { FrappeError, networkError } from "@/api/errors"
import { useToastStore } from "@/stores/toast"
import { notifyLoginError } from "./login-errors"

describe("login error toasts", () => {
	beforeEach(() => setActivePinia(createPinia()))

	it("shows a refused login as Fusion's error toast with the server reason", () => {
		notifyLoginError(new FrappeError("Incorrect OTP. 2 attempt(s) left.", { status: 417, excType: "ValidationError" }), "Invalid OTP")
		notifyLoginError(new FrappeError("", { status: 404, excType: "DoesNotExistError" }), "Failed to send OTP")
		expect(useToastStore().toasts.map(({ title, message, tone }) => [title, message, tone])).toEqual([
			["Error", "Incorrect OTP. 2 attempt(s) left.", "error"],
			["Error", "Failed to send OTP", "error"],
		])
	})

	it("leaves server, network and rate-limit failures to the shared error toast", () => {
		notifyLoginError(new FrappeError("Boom", { status: 500 }), "Invalid OTP")
		notifyLoginError(networkError("network"), "Invalid OTP")
		notifyLoginError(new FrappeError("Slow down", { status: 429 }), "Invalid OTP")
		expect(useToastStore().toasts.map((toast) => toast.title)).toEqual(["Server error", "You are offline", "Too many requests"])
	})
})
