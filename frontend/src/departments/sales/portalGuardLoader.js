/** Set by the /web entry (main.js). Shared files reach the guard through here, because Desk bundles them too and cannot resolve the portal's `@/` imports. */
let loader = null

export function setPortalGuardLoader(load) {
	loader = load
}

export async function loadPortalGuard() {
	if (!loader) throw new Error("The Sales portal guard is only available in /web.")
	return loader()
}
