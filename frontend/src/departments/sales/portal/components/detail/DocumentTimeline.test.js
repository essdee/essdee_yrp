// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import DocumentTimeline from "./DocumentTimeline.vue"
import { addDocumentComment } from "@/api/common"

vi.mock("@/api/common", () => ({ addDocumentComment: vi.fn() }))
let app, root, refresh
async function mount(canComment = true) {
	refresh = vi.fn()
	root = document.createElement("div")
	document.body.append(root)
	app = createApp(DocumentTimeline, { doc: { doctype: "YRP Sales Order", name: "LOCAL-ONLY-ORDER" }, docinfo: { can_comment: canComment }, onRefresh: refresh })
	app.mount(root)
	await nextTick()
}
async function type(text) {
	const input = root.querySelector("textarea")
	input.value = text
	input.dispatchEvent(new Event("input", { bubbles: true }))
	await nextTick()
	return input
}
beforeEach(() => vi.clearAllMocks())
afterEach(() => { app?.unmount(); document.body.innerHTML = "" })
it.each(["ctrlKey", "metaKey"])("submits a timeline comment with %s+Enter and refreshes", async (key) => {
	addDocumentComment.mockResolvedValue({ name: "LOCAL-COMMENT" })
	await mount()
	const input = await type("  Local-only: 12 boxes / 144 pieces.  ")
	input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", [key]: true, bubbles: true }))
	await new Promise((resolve) => setTimeout(resolve))
	expect(addDocumentComment).toHaveBeenCalledWith("YRP Sales Order", "LOCAL-ONLY-ORDER", "Local-only: 12 boxes / 144 pieces.")
	expect(input.value).toBe("")
	expect(refresh).toHaveBeenCalledOnce()
})
it("preserves the draft after a failed request", async () => {
	addDocumentComment.mockRejectedValue(new Error("Permission changed"))
	await mount()
	const input = await type("Keep this draft")
	root.querySelector("form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }))
	await new Promise((resolve) => setTimeout(resolve))
	expect(input.value).toBe("Keep this draft")
	expect(refresh).not.toHaveBeenCalled()
})
it("does not offer comments to a reader without comment permission", async () => {
	await mount(false)
	expect(root.querySelector("textarea")).toBeNull()
})
