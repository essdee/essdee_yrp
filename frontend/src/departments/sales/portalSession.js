import { startWebSessionManager } from "@/auth/session-manager"
import { useSessionStore } from "@/stores/session"

let sessionManagerStarted = false

/** Sync the partner session store and 401/403 manager with the loaded partner boot (portal routes only). */
export function syncPartnerSession(boot) {
	if (!sessionManagerStarted) {
		startWebSessionManager()
		sessionManagerStarted = true
	}
	if (!boot) return
	const session = useSessionStore()
	if (!boot.isGuest && boot.user && boot.user !== "Guest") {
		if (session.user !== boot.user || session.isExpired) {
			session.signIn({ user: boot.user, csrf_token: boot.csrfToken })
		}
	} else {
		session.clear()
	}
}

export function resetPartnerSessionSyncForTests() {
	sessionManagerStarted = false
}
