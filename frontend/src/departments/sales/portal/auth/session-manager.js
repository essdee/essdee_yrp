import { setSessionExpiredHandler } from "@/api/client"
import { useSessionStore } from "@/stores/session"
import { useToastStore } from "@/stores/toast"
import { getSafeRedirect } from "./redirect"

export const SESSION_EXPIRED_MESSAGE = "Your session has expired. Please sign in again."

/** The API-error interceptor for expiry: one toast and one redirect to login, back to the current page after. */
export function createSessionExpiryHandler(router) {
	return function handleSessionExpired() {
		const session = useSessionStore()
		if (session.isExpired) return true
		if (!session.expire()) return false
		useToastStore().show({ title: "Session expired", message: SESSION_EXPIRED_MESSAGE, tone: "warning" })
		const redirect = getSafeRedirect(router.currentRoute.value.fullPath)
		router.replace({ name: "login", query: redirect ? { redirect } : {} })
		return true
	}
}

export function startSessionManager(router) {
	setSessionExpiredHandler(createSessionExpiryHandler(router))
}
