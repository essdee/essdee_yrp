import { describe, expect, it, vi } from "vitest"
import { notifyError } from "@/api/notify"
import { useDetailLoader } from "./useDetailLoader"

vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))

function deferred() {
	let resolve
	let reject
	const promise = new Promise((ok, fail) => {
		resolve = ok
		reject = fail
	})
	return { promise, resolve, reject }
}

describe("useDetailLoader", () => {
	it("keeps the newest load when an older one finishes late", async () => {
		const pending = { A: deferred(), B: deferred() }
		const loader = useDetailLoader((name) => pending[name].promise, "Failed")
		const first = loader.load("A")
		const second = loader.load("B")
		pending.B.resolve("doc B")
		await second
		pending.A.resolve("doc A")
		await first
		expect(loader.data.value).toBe("doc B")
		expect(loader.isLoading.value).toBe(false)
	})

	it("reports errors with a fallback message and marks refreshes", async () => {
		const failing = deferred()
		const loader = useDetailLoader(() => failing.promise, "Failed to load")
		const run = loader.load("A", { refresh: true })
		expect([loader.isLoading.value, loader.isRefreshing.value]).toEqual([false, true])
		const failure = new Error("")
		failing.reject(failure)
		await run
		expect(loader.error.value).toBe("Failed to load")
		expect(notifyError).toHaveBeenCalledWith(failure)
		expect(loader.isRefreshing.value).toBe(false)
	})
})

describe("useDetailLoader identity", () => {
	it("drops document A when switching to document B fails", async () => {
		const loader = useDetailLoader(async (name) => {
			if (name === "B") throw new Error("Not permitted")
			return { doc: { name } }
		}, "Failed")
		await loader.load("A")
		expect(loader.isLoadedFor("A")).toBe(true)
		await loader.load("B")
		expect(loader.data.value).toBe(null)
		expect(loader.error.value).toBe("Not permitted")
		expect(loader.isLoadedFor("A")).toBe(false)
		expect(loader.isLoadedFor("B")).toBe(false)
	})

	it("keeps the document on a failed refresh but blocks its actions", async () => {
		let fail = false
		const loader = useDetailLoader(async (name) => {
			if (fail) throw new Error("Offline")
			return { doc: { name } }
		}, "Failed")
		await loader.load("A")
		fail = true
		await loader.load("A", { refresh: true })
		expect(loader.data.value.doc.name).toBe("A")
		expect(loader.isLoadedFor("A")).toBe(false)
	})
})
