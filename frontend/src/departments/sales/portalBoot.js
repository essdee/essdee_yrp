import { useBootStore } from "@/stores/boot"

let bootPromise = null
let bootLoaded = false

export function isPartnerInstalled(webBoot = globalThis.window?.frappe?.boot) {
	return Boolean(webBoot?.partner_installed)
}

/** Lazily fetch `essdee_yrp_partner.api.boot.get_boot` once per session, sharing one CSRF token and in-flight call.
 * Kept free of portal session/API/UI imports so card-permission checks on non-portal /web pages stay tiny. */
export async function ensurePartnerBoot({ force = false } = {}) {
	if (!isPartnerInstalled()) return null
	const boot = useBootStore()
	if (bootLoaded && !force) return boot
	if (!bootPromise || force) {
		bootPromise = (async () => {
			try {
				if (force) await boot.refresh()
				else await boot.load()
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
}
