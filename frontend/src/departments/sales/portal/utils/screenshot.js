import { useToastStore } from "@/stores/toast"

/** A PNG of an inline-styled node: the node drawn through an SVG foreignObject, so no library is needed. */
export async function renderPng(node, { scale = 2, background = "#ffffff" } = {}) {
	const width = node.scrollWidth
	const height = node.scrollHeight
	// The source sits off-screen; the copy is drawn at the canvas origin.
	const copy = node.cloneNode(true)
	Object.assign(copy.style, { position: "static", left: "0", top: "0" })
	const markup = new XMLSerializer().serializeToString(copy)
	const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}"><foreignObject x="0" y="0" width="100%" height="100%">${markup}</foreignObject></svg>`
	const image = new Image()
	image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
	await image.decode()
	const canvas = document.createElement("canvas")
	canvas.width = width * scale
	canvas.height = height * scale
	const context = canvas.getContext("2d")
	context.fillStyle = background
	context.fillRect(0, 0, canvas.width, canvas.height)
	context.scale(scale, scale)
	context.drawImage(image, 0, 0)
	const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/png"))
	if (!blob) throw new Error("Failed to encode PNG")
	return blob
}

function download(blob, filename) {
	const url = URL.createObjectURL(blob)
	const link = Object.assign(document.createElement("a"), { href: url, download: filename })
	document.body.appendChild(link)
	link.click()
	link.remove()
	URL.revokeObjectURL(url)
}

/** Fusion useCrcScreenshot: copy the PNG to the clipboard to paste into a chat; download it when the
 * browser cannot copy an image (http page, unsupported or blocked). */
export async function captureScreenshot(node, filename = "cutting-ratio.png") {
	const toast = useToastStore()
	if (!node) return toast.warn("Screenshot unavailable", "Render target not mounted yet")
	const secure = window.isSecureContext && navigator.clipboard?.write && typeof window.ClipboardItem !== "undefined"
	if (secure) {
		try {
			await navigator.clipboard.write([new window.ClipboardItem({ "image/png": renderPng(node) })])
			return toast.success("Copied", "Screenshot copied — paste it into your chat")
		} catch {
			// Copy blocked: download instead.
		}
	}
	try {
		download(await renderPng(node), filename)
		toast.show({
			title: "Downloaded instead",
			message: window.isSecureContext ? "Clipboard was blocked by the browser — PNG downloaded instead" : "Copy needs an https page — PNG downloaded instead",
			tone: "neutral",
		})
	} catch (error) {
		toast.error("Screenshot failed", error?.message || String(error))
	}
}
