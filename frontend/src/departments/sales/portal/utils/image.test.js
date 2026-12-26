// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { optimizePhotoFile } from "./image"

describe("optimizePhotoFile", () => {
	afterEach(() => {
		vi.restoreAllMocks()
		delete globalThis.createImageBitmap
	})

	it("returns non-image, gif, and small files unchanged", async () => {
		const voice = new File([new Uint8Array(100_000)], "note.webm", { type: "audio/webm" })
		const gif = new File([new Uint8Array(100_000)], "anim.gif", { type: "image/gif" })
		const tiny = new File([new Uint8Array(1024)], "tiny.png", { type: "image/png" })
		expect(await optimizePhotoFile(voice)).toBe(voice)
		expect(await optimizePhotoFile(gif)).toBe(gif)
		expect(await optimizePhotoFile(tiny)).toBe(tiny)
	})

	it("downscales large photos to maxDimension and converts them to JPEG", async () => {
		const close = vi.fn()
		globalThis.createImageBitmap = vi.fn(async () => ({ width: 3200, height: 2400, close }))
		const ctx = { fillStyle: "", fillRect: vi.fn(), drawImage: vi.fn() }
		const canvas = {
			width: 0,
			height: 0,
			getContext: vi.fn(() => ctx),
			toBlob: vi.fn((cb) => cb(new Blob([new Uint8Array(12_000)], { type: "image/jpeg" }))),
		}
		const origCreate = document.createElement.bind(document)
		vi.spyOn(document, "createElement").mockImplementation((tag) => (tag === "canvas" ? canvas : origCreate(tag)))

		const raw = new File([new Uint8Array(250_000)], "IMG_001.PNG", { type: "image/png" })
		const result = await optimizePhotoFile(raw)

		expect(canvas.width).toBe(1600)
		expect(canvas.height).toBe(1200)
		expect(result.name).toBe("IMG_001.jpg")
		expect(result.type).toBe("image/jpeg")
		expect(result.size).toBe(12_000)
		expect(close).toHaveBeenCalledOnce()
	})

	it("falls back to the original file when decoding fails", async () => {
		globalThis.createImageBitmap = vi.fn(async () => {
			throw new Error("Unsupported HEIC")
		})
		const heic = new File([new Uint8Array(100_000)], "photo.heic", { type: "image/heic" })
		expect(await optimizePhotoFile(heic)).toBe(heic)
	})
})
