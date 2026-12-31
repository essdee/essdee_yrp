import { describe, expect, it } from "vitest"
import { addTags, croppedFile, selectedCatalogueRows, getBulkDeleteConfirm, getCategorizationChanges, getDeleteConfirm, getDeletedMessage, getUploadedMessage, moveRow, removeTag } from "./media"

const detail = { categories: [{ category: "Fit", value: "Slim" }, { category: "Sleeve", value: null }], tags: ["Combo"] }

describe("item dialog media", () => {
	it("words confirms and toasts as Fusion does", () => {
		expect(getDeleteConfirm("Thumbnail")).toEqual({ title: "Delete Thumbnail?", message: "Are you sure you want to delete this thumbnail? This action cannot be undone." })
		expect(getBulkDeleteConfirm(1).title).toBe("Delete 1 image?")
		expect(getBulkDeleteConfirm(3).message).toBe("Are you sure you want to delete 3 catalogue images? This action cannot be undone.")
		expect([getUploadedMessage(1), getUploadedMessage(2)]).toEqual(["1 image uploaded", "2 images uploaded"])
		expect([getDeletedMessage(1), getDeletedMessage(0)]).toEqual(["1 image deleted", "0 images deleted"])
	})

	it("moves a dragged catalogue row and ignores a drop on itself", () => {
		const rows = [{ name: "a" }, { name: "b" }, { name: "c" }]
		expect(moveRow(rows, 0, 2)).toEqual(["b", "c", "a"])
		expect(moveRow(rows, 2, 0)).toEqual(["c", "a", "b"])
		expect(moveRow(rows, 1, 1)).toBeNull()
		expect(moveRow(rows, null, 1)).toBeNull()
	})

	it("adds tags once and removes them", () => {
		expect(addTags(["Combo"], ["Combo", "", "July"])).toEqual(["Combo", "July"])
		expect(removeTag(["Combo", "July"], "Combo")).toEqual(["July"])
	})

	it("sends only the categories or tags that changed", () => {
		expect(getCategorizationChanges(detail, {}, null)).toBeNull()
		expect(getCategorizationChanges(detail, { Fit: "Slim" }, ["Combo"])).toBeNull()
		expect(getCategorizationChanges(detail, { Sleeve: "Half" }, null)).toEqual({
			categories: JSON.stringify([{ category: "Fit", value: "Slim" }, { category: "Sleeve", value: "Half" }]),
		})
		expect(getCategorizationChanges(detail, { Fit: "" }, [])).toEqual({
			categories: JSON.stringify([{ category: "Fit", value: null }, { category: "Sleeve", value: null }]),
			tags: "[]",
		})
	})
})

describe("Fusion media parity", () => {
	it("preserves the picked PNG filename and the JPEG crop bytes", async () => {
		const blob = new Blob(["jpeg crop"], { type: "image/jpeg" })
		const file = croppedFile(blob, "sample.png")
		expect(file.name).toBe("sample.png")
		expect(file.type).toBe("image/jpeg")
		expect(await file.text()).toBe("jpeg crop")
		expect(croppedFile(blob).name).toBe("cropped.jpg")
	})

	it("selects all child rows sharing a URL and leaves other files alone", () => {
		const images = [{ name: "a", image: "/files/a.png" }, { name: "b", image: "/files/a.png" }, { name: "c", image: "/files/c.png" }]
		const urls = new Set(images.map((row) => row.image))
		expect(urls.size).toBe(2)
		expect(selectedCatalogueRows(images, new Set(["/files/a.png"]))).toEqual(["a", "b"])
		expect(selectedCatalogueRows(images, urls)).toEqual(["a", "b", "c"])
		expect(selectedCatalogueRows(images, new Set())).toEqual([])
	})
})
