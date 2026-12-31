import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { call, getCookieUser } from "@/api/client"
import { useSessionStore } from "@/stores/session"
import { useToastStore } from "@/stores/toast"
import { SESSION_EXPIRED_MESSAGE, startSessionManager } from "./session-manager.js"

function jsonResponse(status, body) {
	return { ok: status < 400, status, headers: new Headers(), json: async () => body }
}

function fakeRouter(fullPath) {
	return { currentRoute: { value: { fullPath } }, replace: vi.fn() }
}

const EXPIRED = { session_expired: 1, exc_type: "PermissionError", exception: "frappe.exceptions.PermissionError: Not permitted" }

describe("session expiry interceptor", () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		vi.stubGlobal("document", { cookie: "user_id=partner%40example.invalid" })
		vi.stubGlobal("fetch", vi.fn(async () => jsonResponse(403, EXPIRED)))
	})

	function signIn() {
		useSessionStore().signIn({ user: "partner@example.invalid", csrf_token: "token" })
	}

	it("redirects once to login with the current page and shows one toast for a burst of failures", async () => {
		const router = fakeRouter("/orders/1")
		startSessionManager(router)
		signIn()

		const calls = [call("a.one"), call("a.two"), call("a.three", {}, { toastErrors: false })]
		const results = await Promise.allSettled(calls)

		expect(results.every((result) => result.reason?.isSessionExpired)).toBe(true)
		expect(useSessionStore().isLoggedIn).toBe(false)
		expect(useToastStore().toasts.map((toast) => toast.message)).toEqual([SESSION_EXPIRED_MESSAGE])
		expect(router.replace).toHaveBeenCalledTimes(1)
		expect(router.replace).toHaveBeenCalledWith({ name: "login", query: { redirect: "/orders/1" } })
	})

	it("ignores an expiry answer to a request sent before a fresh sign-in", async () => {
		const router = fakeRouter("/orders")
		startSessionManager(router)
		signIn()
		let respond
		fetch.mockImplementationOnce(() => new Promise((resolve) => (respond = resolve)))
		const stale = call("a.b")
		signIn()
		await vi.waitFor(() => expect(respond).toBeDefined())
		respond(jsonResponse(403, EXPIRED))
		await expect(stale).rejects.toMatchObject({ isSessionExpired: true })
		expect(useSessionStore().isLoggedIn).toBe(true)
		expect(router.replace).not.toHaveBeenCalled()
		expect(useToastStore().toasts).toEqual([])
	})

	it("treats HTTP 401 as expiry", async () => {
		const router = fakeRouter("/login")
		startSessionManager(router)
		signIn()
		fetch.mockResolvedValue(jsonResponse(401, { exc_type: "SessionExpired" }))
		await expect(call("a.b")).rejects.toMatchObject({ isSessionExpired: true })
		expect(router.replace).toHaveBeenCalledWith({ name: "login", query: {} })
	})

	it("treats a 403 after the user_id cookie is gone as expiry, like desk", async () => {
		const router = fakeRouter("/orders")
		startSessionManager(router)
		signIn()
		document.cookie = ""
		fetch.mockResolvedValue(jsonResponse(403, { exc_type: "PermissionError" }))
		await expect(call("a.b")).rejects.toMatchObject({ isSessionExpired: true })
		expect(router.replace).toHaveBeenCalledTimes(1)
	})

	it("keeps a signed-in user on the page for a plain permission error and toasts it", async () => {
		const router = fakeRouter("/orders")
		startSessionManager(router)
		signIn()
		fetch.mockResolvedValue(jsonResponse(403, { exc_type: "PermissionError", _error_message: "Not allowed here" }))
		await expect(call("a.b")).rejects.toMatchObject({ isPermission: true, isSessionExpired: false })
		expect(router.replace).not.toHaveBeenCalled()
		expect(useSessionStore().isLoggedIn).toBe(true)
		expect(useToastStore().toasts[0]).toMatchObject({ title: "Access denied", message: "Not allowed here" })
	})

	it("leaves a guest's errors to the caller, without a redirect", async () => {
		const router = fakeRouter("/login")
		startSessionManager(router)
		await expect(call("essdee_yrp_partner.api.auth.send_otp", {}, { toastErrors: false })).rejects.toThrow()
		expect(router.replace).not.toHaveBeenCalled()
		expect(useToastStore().toasts).toHaveLength(0)
	})

	it("reads the Frappe user cookie", () => {
		expect(getCookieUser("a=1; user_id=x%40y.z; sid=s")).toBe("x@y.z")
		expect(getCookieUser("user_id=Guest")).toBe("")
		expect(getCookieUser("")).toBe("")
		expect(getCookieUser(null)).toBe(null)
	})
})
