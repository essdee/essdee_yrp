import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { useBootStore } from "./boot"
import { useSessionStore } from "./session"

describe("session store", () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => ({}) })))
		useBootStore().refresh = vi.fn()
	})

	it("starts from the server-rendered boot user without a request", () => {
		useBootStore().user = "partner@example.invalid"
		expect(useSessionStore().isLoggedIn).toBe(true)
		expect(fetch).not.toHaveBeenCalled()
	})

	it("expires once, and a new sign in clears the expiry", () => {
		const session = useSessionStore()
		session.signIn({ user: "partner@example.invalid", csrf_token: "token" })
		expect(session.expire()).toBe(true)
		expect(session.expire()).toBe(false)
		expect(session).toMatchObject({ isLoggedIn: false, isExpired: true })
		session.signIn({ user: "partner@example.invalid", csrf_token: "token" })
		expect(session).toMatchObject({ isLoggedIn: true, isExpired: false })
	})

	it("does not expire a guest", () => {
		expect(useSessionStore().expire()).toBe(false)
	})

	it("logs out and reloads the boot", async () => {
		const session = useSessionStore()
		session.signIn({ user: "partner@example.invalid", csrf_token: "token" })
		await session.logout()
		expect(session.isLoggedIn).toBe(false)
		expect(useBootStore().refresh).toHaveBeenCalled()
	})
})
