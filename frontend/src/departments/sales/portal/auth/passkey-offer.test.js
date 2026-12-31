import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import * as api from "@/api/passkeys"
import { requestPasskeyOffer, shouldOfferPasskey, takePasskeyOffer } from "./passkey-offer"

vi.mock("@/api/passkeys", () => ({ getPasskeyCapability: vi.fn(), getPasskeys: vi.fn() }))

beforeEach(() => {
	vi.clearAllMocks()
	takePasskeyOffer()
	vi.stubGlobal("PublicKeyCredential", function PublicKeyCredential() {})
	vi.stubGlobal("navigator", { credentials: {} })
})
afterEach(() => vi.unstubAllGlobals())

describe("passkey offer after an OTP login", () => {
	it("hands the requested user out once", () => {
		requestPasskeyOffer("ravi")
		expect(takePasskeyOffer()).toBe("ravi")
		expect(takePasskeyOffer()).toBe(null)
	})

	it("offers only when the user has no passkey on any device", async () => {
		api.getPasskeyCapability.mockResolvedValue({ passkey_login: true })
		api.getPasskeys.mockResolvedValueOnce([])
		expect(await shouldOfferPasskey("ravi")).toBe(true)
		api.getPasskeys.mockResolvedValueOnce([{ name: "pk" }])
		expect(await shouldOfferPasskey("ravi")).toBe(false)
	})

	it("offers nothing when passkeys are off, the list fails or no user logged in", async () => {
		api.getPasskeyCapability.mockResolvedValueOnce({ passkey_login: false })
		expect(await shouldOfferPasskey("ravi")).toBe(false)
		expect(api.getPasskeys).not.toHaveBeenCalled()

		api.getPasskeyCapability.mockResolvedValueOnce({ passkey_login: true })
		api.getPasskeys.mockRejectedValueOnce(new Error("offline"))
		expect(await shouldOfferPasskey("ravi")).toBe(false)
		expect(await shouldOfferPasskey(null)).toBe(false)
	})
})
