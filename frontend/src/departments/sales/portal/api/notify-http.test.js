// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { call } from "./client"
import { useBootStore } from "@/stores/boot"
import { useToastStore } from "@/stores/toast"

afterEach(() => {
	vi.unstubAllGlobals()
	delete document.execCommand
	delete navigator.clipboard
})

it("copies the raw traceback from an HTTP 500 response on an insecure portal", async () => {
	setActivePinia(createPinia())
	useBootStore().isDeveloperMode = true
	Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined })
	const trace = "Traceback: LOCAL-BATCH009-ERROR"
	vi.stubGlobal("fetch", vi.fn().mockResolvedValue({
		ok: false, status: 500, headers: new Headers(),
		json: async () => ({ exc_type: "RuntimeError", exception: "RuntimeError: local error", exc: JSON.stringify([trace]) }),
	}))
	await expect(call("essdee_yrp_partner.api.orders.get_all_orders", {}, { httpMethod: "GET" })).rejects.toMatchObject({ status: 500 })
	const action = useToastStore().toasts[0].action
	expect(action.label).toBe("Copy traceback")
	const copied = []
	document.execCommand = vi.fn(() => { copied.push(document.activeElement.value); return true })
	expect(await action.onClick()).toBe(true)
	expect(copied).toEqual([trace])
	expect(document.querySelector("textarea")).toBeNull()
})
