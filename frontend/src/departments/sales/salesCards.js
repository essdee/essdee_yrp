import { SALES_WORKSPACES } from "../launcherCards.js"
import { loadPortalCards } from "./portalGuardLoader.js"

async function getPermittedPartnerKeys() {
	if (!globalThis.window?.frappe?.boot?.partner_installed) return new Set()
	try {
		const { getPermittedPortalCardKeys } = await loadPortalCards()
		return await getPermittedPortalCardKeys()
	} catch {
		return new Set()
	}
}

/** Sales cards the user may open: /web cards by capability `sections` (value or promise), partner cards by the partner app's policy.
 * Pass `{ includePartner: false }` when the caller does not need partner cards (so non-Sales pages never load partner code or call `get_boot`). */
export async function getVisibleSalesCards(sections = {}, { includePartner = true } = {}) {
	if (!includePartner) {
		const readable = await sections
		return SALES_WORKSPACES.filter((card) => !card.partner && Boolean(readable?.[card.key]?.can_read))
	}
	const [readable, permitted] = await Promise.all([sections, getPermittedPartnerKeys()])
	return SALES_WORKSPACES.filter((card) => (card.partner ? permitted.has(card.key) : Boolean(readable?.[card.key]?.can_read)))
}
