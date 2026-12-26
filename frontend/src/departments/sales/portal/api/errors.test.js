import { describe, expect, it } from "vitest"
import { FrappeError, networkError, parseFrappeError, parseServerMessages, toPlainText } from "./errors.js"
import responses from "./fixtures/frappe-responses.json"

const parse = (name, options = {}) => parseFrappeError({ ...responses[name], ...options })

describe("parseFrappeError with payloads captured from yrp.site", () => {
	it("ValidationError uses the msgprint text and title", () => {
		const error = parse("validation")
		expect(error).toBeInstanceOf(FrappeError)
		expect(error.userMessage).toBe("Enter a valid 10 digit mobile number.")
		expect(error.title).toBe("Invalid Mobile Number")
		expect(error.isValidation).toBe(true)
		expect(error.isPermission).toBe(false)
	})

	it("MandatoryError is a validation error", () => {
		const error = parse("mandatory")
		expect(error.excType).toBe("MandatoryError")
		expect(error.isValidation).toBe(true)
		expect(error.message).toBe("Error: Value missing for ToDo: Description")
	})

	it("PermissionError strips html from the message", () => {
		const error = parse("permission")
		expect(error.isPermission).toBe(true)
		expect(error.message).toContain("Function frappe.client.get_list is not whitelisted.")
		expect(error.message).not.toContain("<strong>")
	})

	it("DoesNotExistError is not found", () => {
		const error = parse("not_found")
		expect(error.isNotFound).toBe(true)
		expect(error.message).toBe("ToDo does-not-exist not found")
	})

	it("CSRFTokenError is flagged", () => {
		const error = parse("csrf")
		expect(error.isCSRF).toBe(true)
		expect(error.status).toBe(400)
	})

	it("RateLimitExceededError keeps retry-after", () => {
		const error = parse("rate_limited", { retryAfter: 60 })
		expect(error.isRateLimited).toBe(true)
		expect(error.retryAfter).toBe(60)
	})

	it("500 exposes the traceback only in developer mode", () => {
		expect(parse("server_error").traceback).toBe("")
		const error = parse("server_error", { isDeveloperMode: true })
		expect(error.isServer).toBe(true)
		expect(error.message).toBe("'int' object is not iterable")
		expect(error.traceback).toContain("Traceback")
	})

	it("session expiry needs 401 or an auth error on a signed-in session", () => {
		expect(parseFrappeError({ status: 401, body: {} }).isSessionExpired).toBe(true)
		const body = { exc_type: "AuthenticationError" }
		expect(parseFrappeError({ status: 403, body }).isSessionExpired).toBe(false)
		expect(parseFrappeError({ status: 403, body, wasLoggedIn: true }).isSessionExpired).toBe(true)
	})

	it("survives empty and malformed bodies", () => {
		expect(parseFrappeError({ status: 502, body: undefined }).message).toMatch(/went wrong/)
		expect(parseFrappeError({ body: { _server_messages: "not json" } }).message).toMatch(/went wrong/)
		expect(parseFrappeError({ body: { _error_message: "<p>Gone</p>" } }).message).toBe("Gone")
	})
})

describe("server messages", () => {
	it("reads success msgprints with their indicator", () => {
		const [saved] = parseServerMessages(responses.success_messages.body._server_messages)
		expect(saved).toMatchObject({ message: "Saved", indicator: "green", alert: true })
	})

	it("converts html to plain text without running it", () => {
		expect(toPlainText("<b>Qty</b> &amp; <i>Rate</i><br>required<script>x</script>")).toBe(
			"Qty & Rate\nrequired x",
		)
	})
})

describe("network errors", () => {
	it("flags network failures and timeouts", () => {
		expect(networkError("network").isNetwork).toBe(true)
		expect(networkError("timeout").isTimeout).toBe(true)
	})
})
