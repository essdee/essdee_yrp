// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import { addAuditComment, deleteAuditComment, editAuditComment } from "@/api/audit"
import { useBootStore } from "@/stores/boot"
import AuditComments from "./AuditComments.vue"

vi.mock("@/api/audit", () => ({ addAuditComment: vi.fn(), deleteAuditComment: vi.fn(), editAuditComment: vi.fn() }))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: { props: ["open", "title"], setup: (props, { slots }) => () => (props.open === false ? null : h("section", { "data-title": props.title }, [slots.default?.(), slots.actions?.()])) },
}))

const MINE = { name: "C-1", owner: "me@x.in", owner_name: "Me", content: "Bin cards missing", creation: "2026-11-20 10:00:00" }
const THEIRS = { name: "C-2", owner: "ravi@x.in", owner_name: "Ravi", content: "Recounted", creation: "2026-11-20 10:05:00" }
let app, container, changes
const flush = async () => {
	for (let index = 0; index < 5; index++) await nextTick()
}
const $ = (selector) => container.querySelector(selector)

async function render(props = {}, roles = []) {
	changes = []
	container = document.createElement("div")
	document.body.append(container)
	const pinia = createPinia()
	app = createApp({ render: () => h(AuditComments, { doctype: "EYP Audit Finding", name: "F-1", comments: [MINE, THEIRS], onChanged: (reply) => changes.push(reply), ...props }) }).use(pinia)
	Object.assign(useBootStore(pinia), { user: "me@x.in", roles })
	app.mount(container)
	await flush()
}

function type(value) {
	const input = $("[data-audit-comment-text]")
	input.value = value
	input.dispatchEvent(new Event("input"))
	return nextTick()
}

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
})

describe("Audit comments", () => {
	it("lists the comments read only, with Edit comment on the user's own only", async () => {
		await render()
		expect([...container.querySelectorAll("[data-audit-comment-content]")].map((row) => row.textContent)).toEqual(["Bin cards missing", "Recounted"])
		expect(container.querySelector("textarea")).toBeNull()
		expect($("[data-audit-comment='C-1'] [data-audit-comment-edit]")).not.toBeNull()
		expect($("[data-audit-comment='C-2'] [data-audit-comment-edit]")).toBeNull()
		expect($("[data-audit-comment='C-1'] [data-audit-comment-delete]")).not.toBeNull()
		expect($("[data-audit-comment='C-2'] [data-audit-comment-delete]")).toBeNull()
	})

	it("lets a System Manager edit any comment, and nobody edit or add when read only", async () => {
		await render({}, ["System Manager"])
		expect(container.querySelectorAll("[data-audit-comment-edit]")).toHaveLength(2)
		expect(container.querySelectorAll("[data-audit-comment-delete]")).toHaveLength(2)
		app.unmount()
		container.remove()
		await render({ readonly: true })
		expect($("[data-audit-comment-edit]")).toBeNull()
		expect($("[data-audit-comment-delete]")).toBeNull()
		expect($("[data-audit-comment-add]")).toBeNull()
	})

	it("adds a typed comment from the dialog and passes the server's comments on", async () => {
		await render()
		$("[data-audit-comment-add]").click()
		await nextTick()
		expect($("[data-title='Add Comment']")).not.toBeNull()
		expect($("[data-audit-comment-submit]").disabled).toBe(true)
		await type("  Stock moved  ")
		expect($("[data-audit-comment-voice-actions]")).toBeNull()
		const reply = { comments: [MINE, THEIRS, { ...MINE, name: "C-3", content: "Stock moved" }] }
		addAuditComment.mockResolvedValue(reply)
		$("[data-audit-comment-submit]").click()
		await flush()
		expect(addAuditComment).toHaveBeenCalledWith("EYP Audit Finding", "F-1", { content: "Stock moved" })
		expect(changes).toEqual([reply])
		expect($("[data-audit-comment-dialog]")).toBeNull()
	})

	it("sends a picked audio file as a voice note instead of text", async () => {
		await render()
		$("[data-audit-comment-add]").click()
		await nextTick()
		const input = $("[data-audit-comment-audio-input]")
		const file = new File(["OggS"], "note.ogg", { type: "audio/ogg" })
		Object.defineProperty(input, "files", { value: [file], configurable: true })
		input.dispatchEvent(new Event("change"))
		await nextTick()
		expect($("[data-audit-comment-text]")).toBeNull()
		expect($("[data-audit-comment-voice]")).not.toBeNull()
		addAuditComment.mockResolvedValue({ comments: [MINE, THEIRS] })
		$("[data-audit-comment-submit]").click()
		await flush()
		expect(addAuditComment).toHaveBeenCalledWith("EYP Audit Finding", "F-1", { file })
	})

	it("edits the user's own comment with its text filled in, and keeps the dialog open when the server refuses", async () => {
		await render()
		$("[data-audit-comment='C-1'] [data-audit-comment-edit]").click()
		await nextTick()
		expect($("[data-title='Edit Comment']")).not.toBeNull()
		expect($("[data-audit-comment-text]").value).toBe("Bin cards missing")
		expect($("[data-audit-comment-voice-actions]")).toBeNull()
		editAuditComment.mockRejectedValueOnce(new Error("Only its author can edit this comment."))
		await type("Bin cards missing on rack 4")
		$("[data-audit-comment-submit]").click()
		await flush()
		expect($("[data-audit-comment-dialog]")).not.toBeNull()
		expect(changes).toEqual([])
		editAuditComment.mockResolvedValue({ comments: [{ ...MINE, content: "Bin cards missing on rack 4" }, THEIRS] })
		$("[data-audit-comment-submit]").click()
		await flush()
		expect(editAuditComment).toHaveBeenLastCalledWith("C-1", "Bin cards missing on rack 4")
		expect(changes).toHaveLength(1)
	})

	it("deletes the user's own comment after a confirm, and keeps the confirm open when the server refuses", async () => {
		await render()
		$("[data-audit-comment='C-1'] [data-audit-comment-delete]").click()
		await nextTick()
		expect($("[data-title='Delete Comment']")).not.toBeNull()
		deleteAuditComment.mockRejectedValueOnce(new Error("Only its author can change this comment."))
		$("[data-audit-comment-delete-confirm]").click()
		await flush()
		expect($("[data-audit-comment-delete-message]")).not.toBeNull()
		expect(changes).toEqual([])
		deleteAuditComment.mockResolvedValue({ comments: [THEIRS] })
		$("[data-audit-comment-delete-confirm]").click()
		await flush()
		expect(deleteAuditComment).toHaveBeenLastCalledWith("C-1")
		expect(changes).toEqual([{ comments: [THEIRS] }])
		expect($("[data-audit-comment-delete-message]")).toBeNull()
	})
})
