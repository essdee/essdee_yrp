// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, h } from "vue"
import { acquireSocket, releaseSocket } from "./socket"
import { useDoctypeUpdates } from "./useDoctypeUpdates"

const socket = vi.hoisted(() => ({ connected: true, on: vi.fn(), off: vi.fn(), emit: vi.fn() }))
vi.mock("./socket", () => ({ acquireSocket: vi.fn(() => socket), releaseSocket: vi.fn() }))
vi.mock("@/stores/boot", () => ({ useBootStore: () => ({ socket: { site: "yrp.site" } }) }))

const mount = (doctype, onChange, options) => {
	const app = createApp({ setup: () => (useDoctypeUpdates(doctype, onChange, options), () => h("div")) })
	app.mount(document.createElement("div"))
	return app
}
const handler = (event) => socket.on.mock.calls.findLast(([name]) => name === event)[1]

afterEach(() => {
	vi.useRealTimers()
	vi.clearAllMocks()
})

describe("useDoctypeUpdates", () => {
	it("joins the doctype room and re-reads once for a burst of that doctype's list/doc updates", () => {
		vi.useFakeTimers()
		const onChange = vi.fn()
		const app = mount("EYP Inventory Audit", onChange)
		expect(acquireSocket).toHaveBeenCalledOnce()
		expect(socket.emit).toHaveBeenCalledWith("doctype_subscribe", "EYP Inventory Audit")
		handler("list_update")({ doctype: "Other" })
		vi.runAllTimers()
		expect(onChange).not.toHaveBeenCalled()
		handler("list_update")({ doctype: "EYP Inventory Audit", name: "IA-1" })
		handler("doc_update")({ doctype: "EYP Inventory Audit", name: "IA-1" })
		vi.runAllTimers()
		expect(onChange).toHaveBeenCalledOnce()
		handler("connect")()
		vi.runAllTimers()
		expect(onChange).toHaveBeenCalledTimes(2)
		app.unmount()
		expect(socket.emit).toHaveBeenCalledWith("doctype_unsubscribe", "EYP Inventory Audit")
		expect(socket.off).toHaveBeenCalledWith("list_update", expect.any(Function))
		expect(releaseSocket).toHaveBeenCalledOnce()
	})

	it("with a name, ignores the events of the doctype's other documents", () => {
		vi.useFakeTimers()
		const onChange = vi.fn()
		const app = mount("EYP Inventory Audit", onChange, { name: () => "IA-1" })
		handler("doc_update")({ doctype: "EYP Inventory Audit", name: "IA-2" })
		handler("list_update")({ doctype: "EYP Inventory Audit", name: "IA-2" })
		vi.runAllTimers()
		expect(onChange).not.toHaveBeenCalled()
		handler("doc_update")({ doctype: "EYP Inventory Audit", name: "IA-1" })
		vi.runAllTimers()
		expect(onChange).toHaveBeenCalledOnce()
		app.unmount()
	})

	it("leaves the doctype room only with the last view listening", () => {
		const first = mount("EYP Inventory Audit", vi.fn())
		const second = mount("EYP Inventory Audit", vi.fn())
		first.unmount()
		expect(socket.emit).not.toHaveBeenCalledWith("doctype_unsubscribe", "EYP Inventory Audit")
		second.unmount()
		expect(socket.emit).toHaveBeenCalledWith("doctype_unsubscribe", "EYP Inventory Audit")
	})
})
