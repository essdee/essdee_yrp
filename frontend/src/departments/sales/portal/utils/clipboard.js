import { useToastStore } from "@/stores/toast"

/** Fusion also supports copying from the local HTTP portal, where Clipboard API is unavailable. */
export async function writeClipboardText(value) {
	const text = String(value)
	try {
		if (navigator.clipboard?.writeText) {
			await navigator.clipboard.writeText(text)
			return true
		}
	} catch {
		// A denied Clipboard API permission can still allow a user-initiated copy.
	}
	const textarea = document.createElement("textarea")
	const focused = document.activeElement
	textarea.value = text
	textarea.style.cssText = "position:fixed;left:-9999px;top:-9999px;opacity:0"
	document.body.appendChild(textarea)
	try {
		textarea.focus()
		textarea.select()
		return document.execCommand("copy")
	} catch {
		return false
	} finally {
		textarea.remove()
		focused?.focus()
	}
}

export async function copyText(value) {
	if (await writeClipboardText(value)) {
		useToastStore().show({ title: "Copied", message: String(value), tone: "success", duration: 1500 })
	} else {
		useToastStore().show({ title: "Could not copy", tone: "warning" })
	}
}
