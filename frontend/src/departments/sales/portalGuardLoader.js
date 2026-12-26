/** Set by the /web entry (main.js). Shared files reach portal loaders through here, because Desk bundles them too and cannot resolve the portal's `@/` imports. */
let guardLoader = null
let cardsLoader = null

export function setPortalGuardLoader(load) {
	guardLoader = load
}

export function setPortalCardsLoader(load) {
	cardsLoader = load
}

export async function loadPortalGuard() {
	if (!guardLoader) throw new Error("The Sales portal guard is only available in /web.")
	return guardLoader()
}

export async function loadPortalCards() {
	if (cardsLoader) return cardsLoader()
	if (guardLoader) return guardLoader()
	throw new Error("The Sales portal cards loader is only available in /web.")
}
