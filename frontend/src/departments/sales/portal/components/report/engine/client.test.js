import { describe, expect, it } from "vitest"
import { reactive, ref } from "vue"
import { createEngineClient } from "./client"

function fakeWorker() {
	return { posted: [], postMessage(message) { this.posted.push(message) }, terminate() {} }
}

describe("engine client", () => {
	it("rejects a load superseded by a newer one as an AbortError, so no failure toast shows", async () => {
		const worker = fakeWorker()
		const client = createEngineClient(worker)
		const loading = client.load({ requestId: "a" })
		worker.onmessage({ data: { id: 1, error: { name: "AbortError", message: "Report load superseded" } } })
		await expect(loading).rejects.toMatchObject({ name: "AbortError" })
	})

	it("turns a failed chunk response into a Frappe error", async () => {
		const worker = fakeWorker()
		const client = createEngineClient(worker)
		const loading = client.load({ requestId: "a" })
		worker.onmessage({ data: { id: 1, error: { message: "x", status: 403, body: { exc_type: "PermissionError", session_expired: 1 } } } })
		await expect(loading).rejects.toMatchObject({ name: "FrappeError", isSessionExpired: true })
	})

	it("posts reactive sort and filters as plain data the worker can clone", async () => {
		const worker = { posted: [], postMessage(message) { this.posted.push(structuredClone(message)) }, terminate() {} }
		const client = createEngineClient(worker)
		const sort = ref({ fieldname: "total", order: "desc" })
		const querying = client.query({ filters: reactive({ item: "vest" }), sort: sort.value })
		expect(worker.posted[0].args).toEqual({ filters: { item: "vest" }, sort: { fieldname: "total", order: "desc" } })
		worker.onmessage({ data: { id: 1, result: { length: 0 } } })
		await expect(querying).resolves.toEqual({ length: 0 })
	})
})
