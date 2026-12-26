import { useBootStore } from "@/stores/boot"
import { useSessionStore } from "@/stores/session"
import { invalidatePrefetches } from "../../portalListPrefetch.js"
import { networkError, parseFrappeError, parseServerMessages } from "./errors"
import { notifyError, notifyServerMessages } from "./notify"

const DEFAULT_TIMEOUT = 30_000
const TIMEOUT = Symbol("timeout")
let sessionExpiredHandler = null

/** The one place that reacts to an expired session; it returns true when it took the error over. */
export function setSessionExpiredHandler(handler) {
	sessionExpiredHandler = handler
}

/** Frappe's `user_id` cookie, dropped on logout or expiry: `null` outside a browser, "" when absent. */
export function getCookieUser(cookie = globalThis.document?.cookie) {
	if (typeof cookie !== "string") return null
	const value = cookie.match(/(?:^|;\s*)user_id=([^;]*)/)?.[1] ?? ""
	return value === "Guest" ? "" : decodeURIComponent(value)
}

async function readJson(response) {
	try {
		return await response.json()
	} catch (error) {
		if (error instanceof SyntaxError) return {}
		throw error
	}
}

export function encodeParams(args = {}) {
	const params = new URLSearchParams()
	for (const [key, value] of Object.entries(args)) {
		if (value === undefined || value === null) continue
		params.set(key, typeof value === "object" ? JSON.stringify(value) : String(value))
	}
	return params
}

function buildRequest(method, args, httpMethod, csrfToken) {
	const headers = { Accept: "application/json", "X-Frappe-CSRF-Token": csrfToken ?? "" }
	if (httpMethod === "GET") {
		const query = encodeParams(args).toString()
		return [`/api/method/${method}${query ? `?${query}` : ""}`, { method: "GET", headers }]
	}
	// A multipart upload (FormData) lets the browser set its own boundary header.
	if (args instanceof FormData) return [`/api/method/${method}`, { method: "POST", headers, body: args }]
	headers["Content-Type"] = "application/json"
	return [`/api/method/${method}`, { method: "POST", headers, body: JSON.stringify(args ?? {}) }]
}

async function send(url, init, { signal, timeout = DEFAULT_TIMEOUT }) {
	const controller = new AbortController()
	const timer = setTimeout(() => controller.abort(TIMEOUT), timeout)
	const cancel = () => controller.abort(signal.reason)
	signal?.addEventListener("abort", cancel, { once: true })
	try {
		const response = await fetch(url, { ...init, signal: controller.signal })
		return { response, body: await readJson(response) }
	} catch (error) {
		if (controller.signal.reason === TIMEOUT) throw networkError("timeout")
		if (signal?.aborted) throw error
		throw networkError("network")
	} finally {
		clearTimeout(timer)
		signal?.removeEventListener("abort", cancel)
	}
}

async function request(method, args, options) {
	const boot = useBootStore()
	const httpMethod = options.httpMethod ?? "POST"
	const isMutation = String(httpMethod).toUpperCase() !== "GET"
	if (isMutation) invalidatePrefetches()
	const token = () => boot.csrfToken || globalThis.window?.csrf_token || globalThis.window?.frappe?.csrf_token || ""
	let result = await send(...buildRequest(method, args, httpMethod, token()), options)
	if (result.body.exc_type === "CSRFTokenError") {
		await boot.refresh()
		result = await send(...buildRequest(method, args, httpMethod, token()), options)
	}
	if (isMutation) invalidatePrefetches()
	return result
}

/** A 403 after another tab logged out carries no `session_expired`; the missing cookie tells, as in desk. */
function toError({ response, body }) {
	const retryAfter = Number(response.headers?.get?.("Retry-After")) || null
	const wasLoggedIn = useSessionStore().isLoggedIn
	const error = parseFrappeError({ status: response.status, body, retryAfter, isDeveloperMode: useBootStore().isDeveloperMode, wasLoggedIn })
	if (wasLoggedIn && error.isPermission && getCookieUser() === "") error.hasExpiredSession = true
	return error
}

function shouldToast(error, toastErrors = true) {
	return typeof toastErrors === "function" ? toastErrors(error) : toastErrors
}

/** The session-expiry handler or one toast, as for any API call; also for errors from outside `call`. */
export function handleApiError(error, { toastErrors = true } = {}) {
	if (error.isSessionExpired && sessionExpiredHandler?.(error)) {
		error.isNotified = true
		return
	}
	if (shouldToast(error, toastErrors)) notifyError(error)
}

/** An expiry answer to a request sent before the latest sign-in says nothing about the new session. */
export async function call(method, args, options = {}) {
	const session = useSessionStore()
	const generation = session.generation
	const report = (error) => {
		if (!(error.isSessionExpired && session.generation !== generation)) handleApiError(error, options)
	}
	let result
	try {
		result = await request(method, args, options)
	} catch (error) {
		if (error.name === "FrappeError") report(error)
		throw error
	}
	if (!result.response.ok) {
		const error = toError(result)
		report(error)
		throw error
	}
	if (options.toastMessages !== false)
		notifyServerMessages(parseServerMessages(result.body._server_messages))
	return options.raw ? result.body : result.body.message
}

/** `get`/`post` for one backend module; callers show their own failure toasts, or pass `toastErrors: true`.
 * `listPair(method)` is a list API and its `_count` twin in the shape the server list kit calls; both toast errors. */
export function createApi(module) {
	const quiet = { toastErrors: false }
	const get = (method, args, options = {}) => call(`${module}.${method}`, args, { httpMethod: "GET", ...quiet, ...options })
	const listCall = (method) => {
		const fn = (args, { signal } = {}) => get(method, args, { toastErrors: true, signal })
		fn.__method = `${module}.${method}`
		return fn
	}
	return {
		get,
		post: (method, args, options = {}) => call(`${module}.${method}`, args, { ...quiet, ...options }),
		listPair: (method) => ({ api: listCall(method), count: listCall(`${method}_count`) }),
	}
}
