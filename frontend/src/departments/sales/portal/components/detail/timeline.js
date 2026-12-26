const SENSITIVE_FIELD = /(api[_\s-]?key|password|secret|token)/i

export function plainText(value) {
	return String(value ?? "")
		.replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
		.replace(/<br\s*\/?>|<\/p>/gi, "\n")
		.replace(/<[^>]*>/g, "")
		.replace(/&nbsp;/g, " ")
		.replace(/&lt;/g, "<")
		.replace(/&gt;/g, ">")
		.replace(/&#39;/g, "'")
		.replace(/&quot;/g, '"')
		.replace(/&amp;/g, "&")
		.replace(/\n{3,}/g, "\n\n")
		.trim()
}

function humanize(fieldname) {
	return String(fieldname).replace(/[_-]+/g, " ").replace(/\b\w/g, (letter) => letter.toUpperCase())
}

export function formatChangedValue(value, fieldname = "") {
	if (SENSITIVE_FIELD.test(fieldname)) return "••••••"
	if (value === null || value === undefined || value === "") return "Empty"
	if (value === true || value === 1) return "Yes"
	if (value === false || value === 0) return "No"
	return typeof value === "object" ? JSON.stringify(value) : String(value)
}

function parseVersion(version) {
	try {
		return typeof version.data === "string" ? JSON.parse(version.data) : version.data ?? {}
	} catch {
		return {}
	}
}

export function getVersionDetails(version) {
	const data = parseVersion(version)
	const changes = (data.changed ?? [])
		.filter((change) => Array.isArray(change) && change[0])
		.map(([fieldname, before, after]) => ({
			fieldname,
			label: humanize(fieldname),
			before: formatChangedValue(before, fieldname),
			after: formatChangedValue(after, fieldname),
		}))
	const rowChanges = [
		data.added?.length && `Added ${data.added.length} row(s)`,
		data.removed?.length && `Removed ${data.removed.length} row(s)`,
	].filter(Boolean)
	if (changes.length) return { content: `Changed ${changes.length} field${changes.length === 1 ? "" : "s"}`, changes }
	if (rowChanges.length) return { content: rowChanges.join(" · "), changes: [] }
	return { content: "Updated the document", changes: [] }
}

const text = (row) => plainText(row.content)

/** Fusion's docinfo sections: [docinfo key, item type, title, content]. */
const SECTIONS = [
	["comments", "comment", () => "Comment", text],
	["communications", "communication", (row) => row.subject || row.communication_medium || "Communication", (row) => plainText(row.content || row.text_content)],
	["automated_messages", "automation", (row) => row.subject || "Automated message", (row) => plainText(row.content || row.text_content)],
	["assignment_logs", "assignment", (row) => row.comment_type || "Assignment", text],
	["assignments", "assignment-current", () => "Currently assigned", (row) => plainText(row.description || row.status || row.owner)],
	["attachment_logs", "attachment", (row) => row.comment_type || "Attachment", text],
	["info_logs", "info", (row) => row.comment_type || "Information", text],
	["workflow_logs", "workflow", () => "Workflow", text],
	["shared", "share", (row) => row.comment_type || "Document shared", text],
	["like_logs", "like", (row) => row.comment_type || "Document liked", text],
	["views", "view", () => "Document viewed", () => ""],
	["milestones", "milestone", (row) => row.track_field || row.label || "Milestone", (row) => plainText(row.value || row.content)],
	["additional_timeline_content", "custom", (row) => row.title || row.label || "Activity", text],
]

/** Fusion shows the raw user or sender, without a full-name lookup. */
function getRowItem(row, index, type) {
	return {
		key: `${type}:${row.name || row.creation || index}`,
		type,
		timestamp: row.creation || row.modified,
		actor: row.comment_by || row.sender_full_name || row.sender || row.owner,
		changes: [],
	}
}

/** Desk docinfo as one newest-first list, as Fusion's activity card: created, versions, comments, logs and
 * attachments (with their link). */
export function normalizeTimeline(docinfo = {}, doc = {}) {
	const items = []
	if (doc.creation) {
		items.push({ key: "created", type: "created", timestamp: doc.creation, actor: doc.owner, title: "Document created", content: doc.name ?? "", changes: [] })
	}
	for (const [index, row] of (docinfo.versions ?? []).entries()) {
		items.push({ ...getRowItem(row, index, "version"), title: "Document updated", ...getVersionDetails(row) })
	}
	for (const [section, type, getTitle, getContent] of SECTIONS) {
		for (const [index, row] of (docinfo[section] ?? []).entries()) {
			items.push({ ...getRowItem(row, index, type), title: getTitle(row), content: getContent(row) })
		}
	}
	for (const [index, file] of (docinfo.attachments ?? []).entries()) {
		items.push({ ...getRowItem(file, index, "file"), title: "Attachment", content: file.file_name || file.name, url: file.file_url })
	}
	return items.sort((a, b) => String(b.timestamp ?? "").localeCompare(String(a.timestamp ?? "")))
}
