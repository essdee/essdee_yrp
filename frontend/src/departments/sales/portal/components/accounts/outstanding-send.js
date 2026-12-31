/** A key for one send dialog or bulk run: the server sends each number once per key. `getRandomValues`, since
 * `randomUUID` exists only on secure (https or localhost) pages. */
export function createRequestKey() {
	return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("")
}

export const SEND_STATUS = {
	sent: { label: "Sent", icon: "circleCheck", tone: "text-ink-green-3" },
	skipped: { label: "Skipped", icon: "ban", tone: "text-ink-gray-5" },
	failed: { label: "Failed", icon: "circleX", tone: "text-ink-red-4" },
}

/** How the statement PDF travels with a template (`pdf` of the templates list). */
export const PDF_NOTE = {
	header: "PDF in the message",
	after: "PDF sent after the message · reaches only customers who wrote in the last 24 hours",
}
