import { describe, expect, it } from "vitest"
import {
	clearAttempt,
	createAttempt,
	formatCountdown,
	getSecondsUntil,
	loadAttempt,
	saveAttempt,
} from "./otp-attempt.js"
import { getSafeRedirect } from "./redirect.js"

function memoryStorage() {
	const values = new Map()
	return {
		getItem: (key) => values.get(key) ?? null,
		setItem: (key, value) => values.set(key, value),
		removeItem: (key) => values.delete(key),
	}
}

describe("otp attempt", () => {
	it("stores the resend deadline so a refresh keeps the countdown", () => {
		const storage = memoryStorage()
		const attempt = createAttempt(
			{ attempt: "abc", resend_after: 30, resends_left: 3, otp_length: 4 },
			"9000000001",
			1_000,
		)
		saveAttempt(attempt, storage)
		const restored = loadAttempt(storage)
		expect(restored.resendAt).toBe(31_000)
		expect(getSecondsUntil(restored.resendAt, 6_000)).toBe(25)
		expect(getSecondsUntil(restored.resendAt, 40_000)).toBe(0)
		clearAttempt(storage)
		expect(loadAttempt(storage)).toBeNull()
	})

	it("formats the countdown as minutes and seconds", () => {
		expect(formatCountdown(25)).toBe("0:25")
		expect(formatCountdown(65)).toBe("1:05")
	})
})

describe("getSafeRedirect", () => {
	it("allows only internal app paths", () => {
		expect(getSafeRedirect("/orders?x=1")).toBe("/orders?x=1")
		expect(getSafeRedirect("//evil.example")).toBeNull()
		expect(getSafeRedirect("https://evil.example")).toBeNull()
		expect(getSafeRedirect("/login")).toBeNull()
		expect(getSafeRedirect(undefined)).toBeNull()
	})
})
