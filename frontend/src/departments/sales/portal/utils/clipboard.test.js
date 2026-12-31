// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { writeClipboardText } from "./clipboard"

const originalClipboard = Object.getOwnPropertyDescriptor(navigator, "clipboard")
afterEach(() => {
	vi.restoreAllMocks()
	delete document.execCommand
	if (originalClipboard) Object.defineProperty(navigator, "clipboard", originalClipboard)
	else delete navigator.clipboard
	document.body.innerHTML = ""
})

describe("clipboard on HTTP and HTTPS", () => {
	it("uses the secure clipboard when available", async () => {
		const writeText = vi.fn().mockResolvedValue(undefined)
		Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText } })
		expect(await writeClipboardText("Traceback: local error")).toBe(true)
		expect(writeText).toHaveBeenCalledWith("Traceback: local error")
		expect(document.querySelector("textarea")).toBeNull()
	})

	it.each([false, true])("falls back when clipboard is absent or denied (%s)", async (denied) => {
		Object.defineProperty(navigator, "clipboard", { configurable: true, value: denied ? { writeText: vi.fn().mockRejectedValue(new Error("Denied")) } : undefined })
		const button = document.createElement("button")
		document.body.appendChild(button)
		button.focus()
		const copied = []
		document.execCommand = vi.fn(() => { copied.push(document.activeElement.value); return true })
		expect(await writeClipboardText("Traceback: local error")).toBe(true)
		expect(copied).toEqual(["Traceback: local error"])
		expect(document.execCommand).toHaveBeenCalledWith("copy")
		expect(document.querySelector("textarea")).toBeNull()
		expect(document.activeElement).toBe(button)
	})

	it("removes the temporary textarea after a failed copy", async () => {
		Object.defineProperty(navigator, "clipboard", { configurable: true, value: undefined })
		document.execCommand = vi.fn(() => { throw new Error("Denied") })
		expect(await writeClipboardText("error")).toBe(false)
		expect(document.querySelector("textarea")).toBeNull()
	})
})
