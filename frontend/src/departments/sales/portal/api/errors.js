const FALLBACK_MESSAGE = "Something went wrong. Please try again."
const VALIDATION_TYPES = new Set([
	"ValidationError",
	"MandatoryError",
	"LinkValidationError",
	"DuplicateEntryError",
	"UniqueValidationError",
	"InvalidNameError",
	"DataError",
	"TimestampMismatchError",
	"CharacterLengthExceededError",
	"InvalidDates",
])
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', "#39": "'", nbsp: " " }

export class FrappeError extends Error {
	constructor(message, details = {}) {
		super(message)
		this.name = "FrappeError"
		Object.assign(this, {
			status: 0,
			excType: "",
			title: "",
			messages: [],
			traceback: "",
			retryAfter: null,
			kind: "",
			wasLoggedIn: false,
			hasExpiredSession: false,
			...details,
		})
	}

	get userMessage() {
		return this.message
	}

	get isPermission() {
		return this.status === 403 || this.excType === "PermissionError"
	}

	get isNotFound() {
		return this.status === 404 || this.excType === "DoesNotExistError"
	}

	get isValidation() {
		return this.status === 417 || VALIDATION_TYPES.has(this.excType)
	}

	/** Frappe answers an expired `sid` as Guest with `session_expired: 1`, or with HTTP 401. */
	get isSessionExpired() {
		const isAuthType = ["SessionExpired", "AuthenticationError"].includes(this.excType)
		return this.status === 401 || this.hasExpiredSession || (this.wasLoggedIn && isAuthType)
	}

	get isCSRF() {
		return this.excType === "CSRFTokenError"
	}

	get isRateLimited() {
		return this.status === 429 || this.excType === "RateLimitExceededError"
	}

	get isServer() {
		return this.status >= 500
	}

	get isNetwork() {
		return this.kind === "network"
	}

	get isTimeout() {
		return this.kind === "timeout"
	}
}

export function toPlainText(html) {
	return String(html ?? "")
		.replace(/<br\s*\/?>/gi, "\n")
		.replace(/<[^>]*>/g, " ")
		.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (_, name) => ENTITIES[name])
		.replace(/[ \t]+/g, " ")
		.replace(/ *\n */g, "\n")
		.trim()
}

export function parseServerMessages(raw) {
	if (!raw) return []
	try {
		return JSON.parse(raw)
			.map((entry) => (typeof entry === "string" ? JSON.parse(entry) : entry))
			.map((entry) => (typeof entry === "object" && entry ? entry : { message: entry }))
			.map((entry) => ({
				message: toPlainText(entry.message),
				title: toPlainText(entry.title),
				indicator: entry.indicator ?? "",
				raiseException: Boolean(entry.raise_exception),
				alert: Boolean(entry.alert),
			}))
			.filter((entry) => entry.message)
	} catch {
		return []
	}
}

function exceptionText(exception) {
	if (typeof exception !== "string") return ""
	return toPlainText(exception.replace(/^[\w.]+(Error|Exception)\s*:\s*/, ""))
}

function parseTraceback(exc) {
	try {
		return JSON.parse(exc).join("\n")
	} catch {
		return typeof exc === "string" ? exc : ""
	}
}

function pickTitle(messages) {
	const title = messages.find((entry) => entry.title && entry.title !== "Message")?.title
	return title ?? ""
}

export function parseFrappeError({
	status = 0,
	body,
	retryAfter = null,
	isDeveloperMode = false,
	wasLoggedIn = false,
}) {
	const data = body && typeof body === "object" ? body : {}
	const messages = parseServerMessages(data._server_messages)
	const message =
		messages.find((entry) => entry.raiseException)?.message ||
		messages[0]?.message ||
		toPlainText(data._error_message) ||
		exceptionText(data.exception) ||
		(typeof data.message === "string" && toPlainText(data.message)) ||
		FALLBACK_MESSAGE
	return new FrappeError(message, {
		status,
		excType: data.exc_type ?? "",
		title: pickTitle(messages),
		messages: messages.map((entry) => entry.message),
		traceback: isDeveloperMode && data.exc ? parseTraceback(data.exc) : "",
		retryAfter,
		wasLoggedIn,
		hasExpiredSession: Boolean(data.session_expired),
	})
}

export function networkError(kind) {
	const message =
		kind === "timeout"
			? "The server is taking too long to respond. Please try again."
			: "Could not reach the server. Check your connection and try again."
	return new FrappeError(message, { kind })
}
