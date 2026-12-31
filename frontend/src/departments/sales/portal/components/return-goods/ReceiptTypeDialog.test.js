// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, nextTick } from "vue"
import { updateReceiptType } from "@/api/return-goods"
import ReceiptTypeDialog from "./ReceiptTypeDialog.vue"

vi.mock("@/api/return-goods", () => ({ updateReceiptType: vi.fn() }))
vi.mock("@/components/ui/Dialog.vue", () => ({ default: { template: "<div><slot/><slot name='footer'/></div>" } }))
let app
let root
let saved
let closed
const button = (label) => [...root.querySelectorAll("button")].find((node) => node.textContent.trim() === label)
async function mount() {
	root = document.createElement("div")
	document.body.append(root)
	saved = vi.fn()
	closed = vi.fn()
	app = createApp(ReceiptTypeDialog, { name: "LOCAL-RETURN-1", open: true, receiptType: "Customer Receipt", onSaved: saved, "onUpdate:open": closed })
	app.mount(root)
	await nextTick()
}
async function select(value) {
	const input = root.querySelector("select")
	input.value = value
	input.dispatchEvent(new Event("change", { bubbles: true }))
	await nextTick()
}
afterEach(() => { app?.unmount(); document.body.innerHTML = ""; vi.clearAllMocks() })

it("prefills the current type and requires a changed valid choice", async () => {
	await mount()
	expect(root.querySelector("select").value).toBe("Customer Receipt")
	expect(button("Save").disabled).toBe(true)
	await select("")
	expect(button("Save").disabled).toBe(true)
	await select("Taxed Invoice")
	expect(button("Save").disabled).toBe(false)
	button("Save").click()
	await nextTick()
	expect(updateReceiptType).toHaveBeenCalledExactlyOnceWith("LOCAL-RETURN-1", "Taxed Invoice")
	expect(saved).toHaveBeenCalledOnce()
	expect(closed).toHaveBeenCalledWith(false)
})

it("prevents double saves and keeps a settlement rejection visible", async () => {
	let reject
	updateReceiptType.mockReturnValueOnce(new Promise((_resolve, fail) => { reject = fail }))
	await mount()
	await select("Taxed Invoice")
	button("Save").click()
	await nextTick()
	expect(button("Save").disabled).toBe(true)
	expect(root.querySelector("select").disabled).toBe(true)
	button("Save").click()
	expect(updateReceiptType).toHaveBeenCalledOnce()
	reject(new Error("Customer Receipt Type cannot be changed after a Credit Note or Journal Entry is raised. Cancel it first."))
	await nextTick()
	await nextTick()
	expect(root.querySelector('[role="alert"]').textContent).toContain("Cancel it first")
	expect(saved).not.toHaveBeenCalled()
	expect(closed).not.toHaveBeenCalled()
	expect(button("Save").disabled).toBe(false)
})
