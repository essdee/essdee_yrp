/** Item dialog media rows (Fusion ItemDetailDialog): the field, its title and what its delete confirm calls it. */
export const MEDIA_FIELDS = [
	{ field: "image", title: "Thumbnail", hint: "Free crop", accept: "image/*", label: "Thumbnail", icon: "image", crop: true },
	{ field: "master_image", title: "Master Image", accept: "image/*", label: "Image", icon: "image" },
	{ field: "master_video", title: "Master Video", accept: "video/*", label: "Video", icon: "film", isVideo: true },
]
export const CATALOGUE = "catalogue_images"

const plural = (count) => (count > 1 ? "s" : "")

export function getDeleteConfirm(label) {
	return { title: `Delete ${label}?`, message: `Are you sure you want to delete this ${label.toLowerCase()}? This action cannot be undone.` }
}

export function getBulkDeleteConfirm(count) {
	return {
		title: `Delete ${count} image${plural(count)}?`,
		message: `Are you sure you want to delete ${count} catalogue image${plural(count)}? This action cannot be undone.`,
	}
}

export const getUploadedMessage = (count) => `${count} image${plural(count)} uploaded`
export const getDeletedMessage = (count) => `${count} image${count === 1 ? "" : "s"} deleted`

/** Catalogue row names after dragging `from` onto `to`; null when dropped on itself. */
export function moveRow(rows, from, to) {
	if (from === null || from === to) return null
	const names = rows.map((row) => row.name)
	const [moved] = names.splice(from, 1)
	names.splice(to, 0, moved)
	return names
}

export function removeTag(tags, tag) {
	return tags.filter((value) => value !== tag)
}

/** Tags with `values` appended, skipping blanks and tags already there. */
export function addTags(tags, values) {
	const next = [...tags]
	for (const value of values) if (value && !next.includes(value)) next.push(value)
	return next
}

/** Category rows with the values the user picked in the dialog. */
export function getCategoryRows(detail, edited) {
	return detail.categories.map((row) => ({ category: row.category, value: row.category in edited ? edited[row.category] || null : row.value }))
}

/** Update payload: categories when a value changed, tags when the tags were edited; null when nothing changed. */
export function getCategorizationChanges(detail, edited, tags) {
	const rows = getCategoryRows(detail, edited)
	const changes = {}
	if (rows.some((row, index) => row.value !== (detail.categories[index].value || null))) changes.categories = JSON.stringify(rows)
	if (tags && JSON.stringify(tags) !== JSON.stringify(detail.tags)) changes.tags = JSON.stringify(tags)
	return Object.keys(changes).length ? changes : null
}

/** Fusion keeps the picked filename even though its crop canvas encodes JPEG. */
export function croppedFile(blob, filename) {
	return new File([blob], filename || "cropped.jpg", { type: blob.type })
}

/** Shared file URLs are selected together, while the API addresses child rows. */
export function selectedCatalogueRows(images, urls) {
	return images.filter((row) => urls.has(row.image)).map((row) => row.name)
}
