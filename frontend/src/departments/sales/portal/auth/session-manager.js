import { setSessionExpiredHandler } from "@/api/client"
import { useSessionStore } from "@/stores/session"
import { useToastStore } from "@/stores/toast"
import { getSafeRedirect } from "./redirect"

export const SESSION_EXPIRED_MESSAGE = "Your session has expired. Please sign in again."

/** The API-error interceptor for expiry: one toast and one redirect to login, back to the current page after. */
export function createSessionExpiryHandler(router, { onExpired } = {}) {
	return function handleSessionExpired() {
		const session = useSessionStore()
		if (session.isExpired) return true
		if (!session.expire()) return false
		useToastStore().show({ title: "Session expired", message: SESSION_EXPIRED_MESSAGE, tone: "warning" })
		if (onExpired) {
			onExpired()
			return true
		}
		const redirect = getSafeRedirect(router.currentRoute.value.fullPath)
		router.replace({ name: "login", query: redirect ? { redirect } : {} })
		return true
	}
}

export function buildWebLoginRedirect(location = globalThis.window?.location) {
	const target = `${location?.pathname || "/web/sales"}${location?.search || ""}${location?.hash || ""}`
	return `/login?redirect-to=${encodeURIComponent(target)}`
}

export function startSessionManager(router, options) {
	setSessionExpiredHandler(createSessionExpiryHandler(router, options))
}

/** In /web, session expiry leaves the SPA for Frappe's /login?redirect-to=<current URL>. */
export function startWebSessionManager(assign = (url) => globalThis.window?.location?.assign?.(url)) {
	setSessionExpiredHandler(createSessionExpiryHandler(null, { onExpired: () => assign(buildWebLoginRedirect()) }))
}
