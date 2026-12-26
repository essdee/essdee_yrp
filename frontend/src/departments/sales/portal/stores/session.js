import { defineStore } from "pinia"
import { logout } from "@/api/auth"
import { useBootStore } from "./boot"

const GUEST = "Guest"

/** The signed-in user, seeded from the server-rendered boot; no polling, an API error reports expiry. */
export const useSessionStore = defineStore("session", {
	state: () => ({ user: useBootStore().user, isExpired: false, generation: 0 }),
	getters: {
		isLoggedIn: (state) => Boolean(state.user) && state.user !== GUEST,
	},
	actions: {
		signIn({ user, csrf_token }) {
			useBootStore().setCsrfToken(csrf_token)
			this.user = user
			this.isExpired = false
			this.generation += 1
		},
		clear() {
			this.user = GUEST
		},
		/** Marks the session expired once; true only for the first caller, which then redirects. */
		expire() {
			if (this.isExpired || !this.isLoggedIn) return false
			this.isExpired = true
			this.clear()
			return true
		},
		async logout() {
			await logout()
			this.clear()
			await useBootStore().refresh()
		},
	},
})
