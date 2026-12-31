import { PORTAL_NAV_ACCESS } from "virtual:sales-portal-access"
import { useBootStore } from "@/stores/boot"
import { evaluatePortalAccess } from "./portalAccessEval.js"
import { ensurePartnerBoot, isPartnerInstalled } from "./portalBoot.js"
import { SALES_PORTAL_CARD_NAV_KEYS } from "./salesPortalViews.js"

const navByKey = Object.fromEntries(PORTAL_NAV_ACCESS.map((entry) => [entry.name, entry]))

/** Permitted partner navigation items in exact partner sidebar/bottom-nav order (lightweight, no workspace/route configs). */
export function getPermittedPortalNavItems() {
	return PORTAL_NAV_ACCESS.filter((entry) => evaluatePortalAccess(entry.access))
}

/** Compute the set of permitted partner Sales launcher card keys using the extracted partner policy + boot. */
export async function getPermittedPortalCardKeys() {
	if (!isPartnerInstalled()) return new Set()
	const boot = await ensurePartnerBoot()
	if (!boot) return new Set()
	const allowed = new Set()
	for (const [cardKey, navKey] of Object.entries(SALES_PORTAL_CARD_NAV_KEYS)) {
		if (navKey === "relay" || navKey === "relay-dashboard") {
			if (useBootStore().canOpenRelay) allowed.add(cardKey)
			continue
		}
		const entry = navByKey[navKey]
		if (entry && evaluatePortalAccess(entry.access)) allowed.add(cardKey)
	}
	return allowed
}
