import { useBootStore } from "@/stores/boot"
import { useSessionStore } from "@/stores/session"
import { startWebSessionManager } from "@/auth/session-manager"

let bootPromise = null
let bootLoaded = false
let sessionManagerStarted = false

export function isPartnerInstalled(webBoot = globalThis.window?.frappe?.boot) {
	return Boolean(webBoot?.partner_installed)
}

function syncSessionFromBoot(boot) {
	const session = useSessionStore()
	if (!boot.isGuest && boot.user && boot.user !== "Guest") {
		if (session.user !== boot.user || session.isExpired) {
			session.signIn({ user: boot.user, csrf_token: boot.csrfToken })
		}
	} else {
		session.clear()
	}
}

/** Lazily fetch `essdee_yrp_partner.api.boot.get_boot` once per session, sharing one CSRF token and in-flight call. */
export async function ensurePartnerBoot({ force = false } = {}) {
	if (!isPartnerInstalled()) return null
	const boot = useBootStore()
	if (!sessionManagerStarted) {
		startWebSessionManager()
		sessionManagerStarted = true
	}
	if (bootLoaded && !force) {
		syncSessionFromBoot(boot)
		return boot
	}
	if (!bootPromise || force) {
		bootPromise = (async () => {
			try {
				if (force) await boot.refresh()
				else await boot.load()
				syncSessionFromBoot(boot)
				bootLoaded = true
				return boot
			} catch (error) {
				bootPromise = null
				throw error
			}
		})()
	}
	return bootPromise
}

export function isPartnerBootLoaded() {
	return bootLoaded
}

export function resetPartnerBootForTests() {
	bootPromise = null
	bootLoaded = false
	sessionManagerStarted = false
}
