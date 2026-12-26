import { describe, expect, it } from "vitest"
import { cleanMobileInput, digitsOnly, normaliseMobileNumber } from "./mobile.js"

describe("normaliseMobileNumber", () => {
	it("keeps the last ten digits of formatted numbers", () => {
		expect(normaliseMobileNumber("+91 90000-00001")).toBe("9000000001")
		expect(normaliseMobileNumber("09000000001")).toBe("9000000001")
		expect(normaliseMobileNumber("9000000001")).toBe("9000000001")
	})

	it("rejects numbers shorter than ten digits", () => {
		expect(normaliseMobileNumber("90000")).toBe("")
		expect(normaliseMobileNumber("")).toBe("")
		expect(normaliseMobileNumber(undefined)).toBe("")
	})
})

describe("mobile input cleaning", () => {
	it("strips non-digits and keeps the last ten digits of pasted numbers", () => {
		expect(cleanMobileInput("98a7")).toBe("987")
		expect(cleanMobileInput("+91 98765 43210")).toBe("9876543210")
	})

	it("limits OTP digits", () => {
		expect(digitsOnly("12 34 56", 4)).toBe("1234")
	})
})
