import { SALES_WORKSPACES } from "../launcherCards.js"
import { loadPortalGuard } from "./portalGuardLoader.js"

async function getPermittedPartnerKeys() {
	if (!globalThis.window?.frappe?.boot?.partner_installed) return new Set()
	try {
		const { getPermittedPortalCardKeys } = await loadPortalGuard()
		return await getPermittedPortalCardKeys()
	} catch {
		return new Set()
	}
}

/** Sales cards the user may open: /web cards by capability `sections` (value or promise), partner cards by the partner app's policy. */
export async function getVisibleSalesCards(sections = {}) {
	const [readable, permitted] = await Promise.all([sections, getPermittedPartnerKeys()])
	return SALES_WORKSPACES.filter((card) => (card.partner ? permitted.has(card.key) : Boolean(readable?.[card.key]?.can_read)))
}
