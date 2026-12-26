const DEFAULT_MAX_DIMENSION = 1600
const DEFAULT_QUALITY = 0.8
const DEFAULT_MIN_BYTES = 50_000

/** Resize and JPEG-compress a photo in the browser before upload to save mobile bandwidth and storage.
 * Falls back to the original file for non-images, GIFs, small files, HEIC, or environments without canvas. */
export async function optimizePhotoFile(
	file,
	{ maxDimension = DEFAULT_MAX_DIMENSION, quality = DEFAULT_QUALITY, minBytes = DEFAULT_MIN_BYTES } = {},
) {
	if (!file || typeof file.type !== "string" || !file.type.startsWith("image/") || file.type === "image/gif") {
		return file
	}
	if (file.size > 0 && file.size < minBytes) return file
	if (typeof createImageBitmap !== "function" || typeof document === "undefined") return file

	let bitmap
	try {
		bitmap = await createImageBitmap(file)
		const { width, height } = bitmap
		if (!width || !height) return file
		const longest = Math.max(width, height)
		const scale = longest > maxDimension ? maxDimension / longest : 1
		const targetW = Math.max(1, Math.round(width * scale))
		const targetH = Math.max(1, Math.round(height * scale))
		const canvas = document.createElement("canvas")
		canvas.width = targetW
		canvas.height = targetH
		const ctx = canvas.getContext("2d")
		if (!ctx) return file
		ctx.fillStyle = "#ffffff"
		ctx.fillRect(0, 0, targetW, targetH)
		ctx.drawImage(bitmap, 0, 0, targetW, targetH)
		const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", quality))
		if (!blob || (scale === 1 && blob.size >= file.size)) return file
		const stem = (file.name || "photo").replace(/\.[^.]+$/, "") || "photo"
		return new File([blob], `${stem}.jpg`, { type: "image/jpeg", lastModified: file.lastModified || Date.now() })
	} catch {
		return file
	} finally {
		bitmap?.close?.()
	}
}
