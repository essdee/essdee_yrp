import { parseFrappeError } from "@/api/errors"

/** Fetch a file from the server and save it; a refused download throws the server's error like any API call. */
export async function saveFile(url, filename, { init = {}, fetcher = fetch, document = globalThis.document } = {}) {
	const response = await fetcher(url, { credentials: "same-origin", ...init })
	if (!response.ok) throw parseFrappeError({ status: response.status, body: await response.json().catch(() => ({})), wasLoggedIn: true })
	const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(await response.blob()), download: filename })
	document.body.append(link)
	link.click()
	link.remove()
	setTimeout(() => URL.revokeObjectURL(link.href))
}
