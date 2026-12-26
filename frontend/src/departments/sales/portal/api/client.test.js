import { beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { useToastStore } from "@/stores/toast"
import { useBootStore } from "@/stores/boot"
import { call, createApi, encodeParams } from "./client.js"
import responses from "./fixtures/frappe-responses.json"

function reply({ status, body }) {
	return { ok: status < 400, status, headers: new Headers(), json: async () => body }
}

describe("call", () => {
	beforeEach(() => {
		setActivePinia(createPinia())
		vi.stubGlobal("fetch", vi.fn())
	})

	it("returns message and toasts success msgprints", async () => {
		fetch.mockResolvedValue(reply(responses.success_messages))
		const body = await call("frappe.desk.form.save.savedocs", {}, { raw: true })
		expect(body.docs[0].doctype).toBe("ToDo")
		expect(useToastStore().toasts[0]).toMatchObject({ title: "Saved", tone: "success" })
	})

	it("retries once after a CSRF error with a refreshed token", async () => {
		const boot = useBootStore()
		boot.refresh = vi.fn(async () => boot.setCsrfToken("fresh", { broadcast: false }))
		fetch
			.mockResolvedValueOnce(reply(responses.csrf))
			.mockResolvedValueOnce(reply({ status: 200, body: { message: 3 } }))
		expect(await call("frappe.client.get_count", { doctype: "ToDo" })).toBe(3)
		expect(fetch.mock.calls[1][1].headers["X-Frappe-CSRF-Token"]).toBe("fresh")
	})

	it("uses GET with encoded query params", async () => {
		fetch.mockResolvedValue(reply({ status: 200, body: { message: "ok" } }))
		await call("app.get_thing", { filters: { a: 1 }, q: "x y" }, { httpMethod: "GET" })
		const [url, init] = fetch.mock.calls[0]
		expect(init.method).toBe("GET")
		expect(url).toBe("/api/method/app.get_thing?filters=%7B%22a%22%3A1%7D&q=x+y")
		expect(encodeParams({ skip: undefined }).toString()).toBe("")
	})

	it("posts a FormData upload as multipart, leaving the boundary header to the browser", async () => {
		fetch.mockResolvedValue(reply({ status: 200, body: { message: "ok" } }))
		const form = new FormData()
		form.append("answer", "ANS-1")
		await call("app.add_proof", form)
		const [url, init] = fetch.mock.calls[0]
		expect([url, init.method, init.body, init.headers["Content-Type"]]).toEqual(["/api/method/app.add_proof", "POST", form, undefined])
		expect(init.headers["X-Frappe-CSRF-Token"]).toBeDefined()
	})

	it("shows one toast for repeated network failures", async () => {
		fetch.mockRejectedValue(new TypeError("Failed to fetch"))
		await expect(call("a.b")).rejects.toMatchObject({ isNetwork: true })
		await expect(call("a.b")).rejects.toMatchObject({ isNetwork: true })
		expect(useToastStore().toasts).toHaveLength(1)
	})

	it("times out with a timeout error", async () => {
		fetch.mockImplementation(
			(url, init) =>
				new Promise((resolve, reject) =>
					init.signal.addEventListener("abort", () =>
						reject(new DOMException("", "AbortError")),
					),
				),
		)
		await expect(call("a.b", {}, { timeout: 10 })).rejects.toMatchObject({ isTimeout: true })
	})

	it("treats a stalled response body as a timeout, not an empty success", async () => {
		fetch.mockImplementation(async (url, init) => ({
			ok: true,
			status: 200,
			headers: new Headers(),
			json: () =>
				new Promise((resolve, reject) =>
					init.signal.addEventListener("abort", () =>
						reject(new DOMException("", "AbortError")),
					),
				),
		}))
		await expect(call("a.b", {}, { timeout: 10 })).rejects.toMatchObject({ isTimeout: true })
	})

	it("still accepts a response whose body is not json", async () => {
		fetch.mockResolvedValue({
			ok: true,
			status: 200,
			headers: new Headers(),
			json: async () => JSON.parse("<html>"),
		})
		await expect(call("a.b")).resolves.toBeUndefined()
	})

	it("lets callers cancel without a toast", async () => {
		fetch.mockImplementation(
			(url, init) =>
				new Promise((resolve, reject) =>
					init.signal.addEventListener("abort", () =>
						reject(new DOMException("", "AbortError")),
					),
				),
		)
		const controller = new AbortController()
		const pending = call("a.b", {}, { signal: controller.signal })
		controller.abort()
		await expect(pending).rejects.toMatchObject({ name: "AbortError" })
		expect(useToastStore().toasts).toHaveLength(0)
	})

	it("shows validation errors as warnings with the server text", async () => {
		fetch.mockResolvedValue(reply(responses.mandatory))
		await expect(call("frappe.client.insert")).rejects.toMatchObject({ isValidation: true })
		expect(useToastStore().toasts[0]).toMatchObject({
			tone: "warning",
			message: "Error: Value missing for ToDo: Description",
		})
	})

	it("offers copy details for server errors", async () => {
		fetch.mockResolvedValue(reply(responses.server_error))
		await expect(call("frappe.client.bulk_update")).rejects.toMatchObject({ isServer: true })
		expect(useToastStore().toasts[0].action.label).toBe("Copy details")
	})

	it("pairs a list API with its count twin over GET; the pair toasts errors", async () => {
		fetch.mockResolvedValueOnce(reply({ status: 200, body: { message: 3 } })).mockResolvedValue(reply(responses.server_error))
		const pair = createApi("app.api").listPair("get_rows")
		expect(await pair.count({ limit: 0 })).toBe(3)
		await expect(pair.api({ start: 0 })).rejects.toMatchObject({ isServer: true })
		expect(fetch.mock.calls.map(([url, init]) => [url, init.method])).toEqual([
			["/api/method/app.api.get_rows_count?limit=0", "GET"],
			["/api/method/app.api.get_rows?start=0", "GET"],
		])
		expect(useToastStore().toasts).toHaveLength(1)
	})
})
