import { translateFusionState } from "./fusion-state"
import { useSessionStore } from "@/stores/session"
import { canAccess } from "@/permissions"
import { useBootStore } from "@/stores/boot"

/** The Fusion landing route from boot; home while that route has nothing built for the user yet. */
export function getLandingRoute(router) {
	const landing = useBootStore().landing
	return canAccess(router.resolve(landing)) ? landing : "/"
}

/** The one route guard: signed out goes to login with `?redirect=`, a route the user may not open shows
Fusion's Access Denied, an unknown one Not Found. */
export function guardRoute(to, router) {
	const session = useSessionStore()
	if (to.meta.guestOnly && session.isLoggedIn) {
		return getLandingRoute(router)
	}
	if (to.meta.public) return true
	if (!session.isLoggedIn) return { name: "login", query: { redirect: to.fullPath } }
	if (to.redirectedFrom && !canAccess(to.redirectedFrom)) return { name: "access-denied", replace: true }
	return canAccess(to) || { name: "access-denied", replace: true }
}

export function installGuards(router) {
	router.beforeEach((to) => translateFusionState(to) ?? guardRoute(to, router))
}
