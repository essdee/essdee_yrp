import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import * as api from "@/api/passkeys"
import {
	CONFIRMATION_NEEDED,
	credentialToJSON,
	fromBase64url,
	hasPasskeyLogin,
	parseCreationOptions,
	parseRequestOptions,
	runConfirmed,
	signInWithPasskey,
	toBase64url,
} from "./passkey"

vi.mock("@/api/passkeys", () => ({
	getPasskeyCapability: vi.fn(),
	beginPasskeyLogin: vi.fn(),
	finishPasskeyLogin: vi.fn(),
	beginPasskeyConfirmation: vi.fn(),
	finishPasskeyConfirmation: vi.fn(),
	beginPasskeyRegistration: vi.fn(),
	finishPasskeyRegistration: vi.fn(),
}))

const bytes = (...values) => new Uint8Array(values).buffer
const text = (buffer) => [...new Uint8Array(buffer)]

function stubBrowser(credentials) {
	vi.stubGlobal("PublicKeyCredential", function PublicKeyCredential() {})
	vi.stubGlobal("navigator", { credentials })
}

describe("passkey WebAuthn JSON", () => {
	it("round-trips base64url without padding or + and /", () => {
		const buffer = bytes(251, 255, 191, 0, 1)
		expect(toBase64url(buffer)).toBe("-_-_AAE")
		expect(text(fromBase64url("-_-_AAE"))).toEqual(text(buffer))
	})

	it("decodes the challenge and credential ids of request and creation options", () => {
		const request = parseRequestOptions({ challenge: "AAE", rpId: "example.com", allowCredentials: [{ id: "AQI", type: "public-key" }] })
		expect(text(request.challenge)).toEqual([0, 1])
		expect(request.rpId).toBe("example.com")
		expect(text(request.allowCredentials[0].id)).toEqual([1, 2])
		expect(parseRequestOptions({ challenge: "AAE" }).allowCredentials).toEqual([])

		const creation = parseCreationOptions({ challenge: "AAE", user: { id: "AwQ", name: "u" }, excludeCredentials: [{ id: "AQI" }] })
		expect(text(creation.user.id)).toEqual([3, 4])
		expect(creation.user.name).toBe("u")
		expect(text(creation.excludeCredentials[0].id)).toEqual([1, 2])
		expect(creation.extensions).toEqual({ credProps: true })
	})

	it("encodes an assertion and a registration for browsers without toJSON", () => {
		const assertion = credentialToJSON({
			id: "AQI",
			rawId: bytes(1, 2),
			type: "public-key",
			response: { clientDataJSON: bytes(1), authenticatorData: bytes(2), signature: bytes(3), userHandle: bytes(4) },
		})
		expect(assertion.response).toEqual({ clientDataJSON: "AQ", authenticatorData: "Ag", signature: "Aw", userHandle: "BA" })
		expect(assertion.clientExtensionResults).toEqual({})

		const registration = credentialToJSON({
			id: "AQI",
			rawId: bytes(1, 2),
			type: "public-key",
			authenticatorAttachment: "platform",
			getClientExtensionResults: () => ({ credProps: { rk: true } }),
			response: { clientDataJSON: bytes(1), attestationObject: bytes(5), getTransports: () => ["internal"] },
		})
		expect(registration.response).toEqual({ clientDataJSON: "AQ", attestationObject: "BQ", transports: ["internal"] })
		expect(registration.clientExtensionResults).toEqual({ credProps: { rk: true } })
		expect(credentialToJSON({ toJSON: () => ({ id: "native" }) })).toEqual({ id: "native" })
	})
})

describe("passkey flows", () => {
	beforeEach(() => vi.clearAllMocks())
	afterEach(() => vi.unstubAllGlobals())

	it("shows passkeys only when the browser and the server support them", async () => {
		vi.stubGlobal("PublicKeyCredential", undefined)
		expect(await hasPasskeyLogin()).toBe(false)
		expect(api.getPasskeyCapability).not.toHaveBeenCalled()

		stubBrowser({})
		api.getPasskeyCapability.mockResolvedValueOnce({ passkey_login: true })
		expect(await hasPasskeyLogin()).toBe(true)
		api.getPasskeyCapability.mockResolvedValueOnce({ passkey_login: false })
		expect(await hasPasskeyLogin()).toBe(false)
		api.getPasskeyCapability.mockRejectedValueOnce(new Error("offline"))
		expect(await hasPasskeyLogin()).toBe(false)
	})

	it("signs in with the number's ceremony and sends the signed credential", async () => {
		const get = vi.fn().mockResolvedValue({ toJSON: () => ({ id: "signed" }) })
		stubBrowser({ get })
		api.beginPasskeyLogin.mockResolvedValue({ state_id: "state", options: { challenge: "AAE" } })
		api.finishPasskeyLogin.mockResolvedValue({ user: "partner", home: "/partner" })

		expect(await signInWithPasskey("9876543210")).toEqual({ user: "partner", home: "/partner" })
		expect(api.beginPasskeyLogin).toHaveBeenCalledWith("9876543210")
		expect(text(get.mock.calls[0][0].publicKey.challenge)).toEqual([0, 1])
		expect(api.finishPasskeyLogin).toHaveBeenCalledWith("state", { id: "signed" })
	})

	it("confirms once and repeats a change that needs a confirmation", async () => {
		const confirm = vi.fn().mockResolvedValue({ status: "ok" })
		const change = vi.fn().mockRejectedValueOnce({ excType: CONFIRMATION_NEEDED }).mockResolvedValueOnce({ name: "pk" })

		expect(await runConfirmed(change, confirm)).toEqual({ name: "pk" })
		expect([change.mock.calls.length, confirm.mock.calls.length]).toEqual([2, 1])
	})

	it("passes other errors through without a confirmation", async () => {
		const confirm = vi.fn()
		const failure = { excType: "ValidationError" }
		await expect(runConfirmed(() => Promise.reject(failure), confirm)).rejects.toBe(failure)
		expect(confirm).not.toHaveBeenCalled()
	})
})
