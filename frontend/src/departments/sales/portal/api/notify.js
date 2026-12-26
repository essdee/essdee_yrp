import { useToastStore } from "@/stores/toast"
import { writeClipboardText } from "@/utils/clipboard"
import { FrappeError } from "./errors"

const FALLBACK_MESSAGE = "Something went wrong. Please try again."
/** Fusion toast lifetimes: a user error stays 10 seconds, a server or unexpected error 15. */
const USER_ERROR_DURATION = 10_000
const ERROR_DURATION = 15_000

function copyDetails(error) {
	return writeClipboardText(error.traceback || `${error.excType || "Error"} (HTTP ${error.status}): ${error.message}`)
}

function getTitle(error) {
	if (error.isNetwork) return "You are offline"
	if (error.isTimeout) return "Request timed out"
	if (error.isRateLimited) return "Too many requests"
	if (error.isPermission) return "Access denied"
	if (error.isNotFound) return "Record not found"
	if (error.status === 409) return "Update conflict"
	if (error.isServer) return "Server error"
	return error.title || "Unable to continue"
}

function isUserError(error) {
	return !error.isServer && !error.isNetwork && !error.isTimeout && (error.status >= 400 || error.isValidation)
}

/** Toast fields for any thrown value: a Frappe error by kind, anything else as an unexpected error. */
export function getErrorToast(error) {
	if (!(error instanceof FrappeError)) {
		return { title: "Unexpected error", message: error?.message || FALLBACK_MESSAGE, tone: "error", duration: ERROR_DURATION }
	}
	const isUser = isUserError(error)
	const toast = { title: getTitle(error), message: error.message, tone: isUser ? "warning" : "error", duration: isUser ? USER_ERROR_DURATION : ERROR_DURATION }
	if (error.isServer) toast.action = { label: error.traceback ? "Copy traceback" : "Copy details", onClick: () => copyDetails(error) }
	return toast
}

function isAbort(error) {
	return error?.name === "AbortError"
}

/** One toast per error, wherever it is caught; session expiry and CSRF retries have their own handling. */
export function notifyError(error) {
	if (!error || isAbort(error) || error.isNotified || error.isSessionExpired || error.isCSRF) return
	if (typeof error === "object") error.isNotified = true
	useToastStore().show(getErrorToast(error))
}

/** The net under every caller: render errors and unhandled promise rejections become toasts too. */
export function installErrorToasts(app, target = window) {
	app.config.errorHandler = (error) => {
		console.error(error)
		notifyError(error)
	}
	target.addEventListener("unhandledrejection", (event) => notifyError(event.reason))
}

const INDICATOR_TONES = { green: "success", red: "error", orange: "warning", yellow: "warning" }

export function notifyServerMessages(messages) {
	const toast = useToastStore()
	for (const entry of messages) {
		toast.show({
			title: entry.title && entry.title !== "Message" ? entry.title : entry.message,
			message: entry.title && entry.title !== "Message" ? entry.message : "",
			tone: INDICATOR_TONES[entry.indicator] ?? "info",
		})
	}
}
