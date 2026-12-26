import { describe, expect, it } from "vitest"
import { formatChangedValue, getVersionDetails, normalizeTimeline, plainText } from "./timeline"

const docinfo = {
	user_info: { "a@x.in": { fullname: "Anu" } },
	versions: [
		{ name: "V1", owner: "a@x.in", creation: "2026-10-02 10:00:00", data: JSON.stringify({ changed: [["order_type", "", "Primary"], ["api_token", "x", "y"]] }) },
		{ name: "V2", owner: "b@x.in", creation: "2026-10-03 10:00:00", data: { added: [["items", {}]] } },
	],
	comments: [{ name: "C1", owner: "a@x.in", creation: "2026-10-04 09:00:00", content: "<p>Call &amp; confirm</p>" }],
}
const doc = { name: "SO-1", owner: "a@x.in", creation: "2026-10-01 09:00:00" }

describe("document timeline", () => {
	it("lists created, versions and comments newest first", () => {
		const items = normalizeTimeline(docinfo, doc)
		expect(items.map((item) => item.key)).toEqual(["comment:C1", "version:V2", "version:V1", "created"])
		expect(items.at(-1)).toMatchObject({ title: "Document created", content: "SO-1", actor: "a@x.in" })
		expect(items[0].content).toBe("Call & confirm")
	})

	it("adds Fusion's other docinfo sections and each attachment with its link, by the raw user or sender", () => {
		const items = normalizeTimeline({
			attachments: [{ name: "F1", owner: "c@x.in", file_name: "note.pdf", file_url: "/private/files/note.pdf" }],
			attachment_logs: [{ name: "L1", owner: "a@x.in", creation: "2026-10-05 09:00:00", comment_type: "Attachment", content: "added <b>note.pdf</b>" }],
			comments: [{ name: "C2", owner: "a@x.in", comment_by: "Desk Guest", creation: "2026-10-04 09:00:00", content: "Hi" }],
			communications: [{ name: "M1", sender: "b@x.in", sender_full_name: "Bala", creation: "2026-10-06 09:00:00", subject: "Dispatch", content: "On the way" }],
			user_info: { "a@x.in": { fullname: "Anu" } },
		})
		expect(items.map((item) => [item.type, item.title, item.content, item.actor])).toEqual([
			["communication", "Dispatch", "On the way", "Bala"],
			["attachment", "Attachment", "added note.pdf", "a@x.in"],
			["comment", "Comment", "Hi", "Desk Guest"],
			["file", "Attachment", "note.pdf", "c@x.in"],
		])
		expect(items.at(-1).url).toBe("/private/files/note.pdf")
	})

	it("describes version changes as before -> after", () => {
		const details = getVersionDetails(docinfo.versions[0])
		expect(details.content).toBe("Changed 2 fields")
		expect(details.changes[0]).toEqual({ fieldname: "order_type", label: "Order Type", before: "Empty", after: "Primary" })
		expect(details.changes[1].after).toBe("••••••")
		expect(getVersionDetails(docinfo.versions[1]).content).toBe("Added 1 row(s)")
		expect(getVersionDetails({ data: "{bad" }).content).toBe("Updated the document")
	})

	it("formats plain values", () => {
		expect([formatChangedValue(1), formatChangedValue(0), formatChangedValue(null)]).toEqual(["Yes", "No", "Empty"])
		expect(plainText("a<br>b<script>x</script>")).toBe("a\nb")
	})

	it("is empty without a document or docinfo", () => {
		expect(normalizeTimeline()).toEqual([])
	})
})
