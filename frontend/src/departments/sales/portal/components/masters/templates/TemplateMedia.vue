<script setup>
import { computed, reactive, ref } from "vue"
import { deleteTemplateMedia, reorderCatalogueImages, uploadTemplateMedia } from "@/api/masters"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { useToastStore } from "@/stores/toast"
import { readBase64 } from "@/utils/files"
import ImageCropper from "./ImageCropper.vue"
import { CATALOGUE, MEDIA_FIELDS, getBulkDeleteConfirm, getDeleteConfirm, getDeletedMessage, getUploadedMessage, moveRow, selectedCatalogueRows } from "./media"

/** Fusion ItemDetailDialog > Media: thumbnail (cropped), master image and video, catalogue images. */
const props = defineProps({ detail: { type: Object, required: true }, canEdit: Boolean })
const emit = defineEmits(["update"])
const toast = useToastStore()
const uploadingField = ref("")
const isReordering = ref(false)
const cropper = reactive({ open: false, file: null })
const confirm = reactive({ open: false, title: "", message: "", action: null, loading: false })
const isSelecting = ref(false)
const selected = ref(new Set())
const drag = reactive({ from: null, over: null })
const images = computed(() => props.detail.catalogue_images)
const isUploading = computed(() => Boolean(uploadingField.value))

async function upload(field, file) {
	uploadingField.value = field
	try {
		emit("update", await uploadTemplateMedia(props.detail.name, field, file.name, await readBase64(file)))
		toast.success("Uploaded", "File uploaded successfully")
	} catch (error) {
		toast.error("Upload Failed", error?.message || "Could not upload file")
	} finally {
		uploadingField.value = ""
	}
}

function pick(media, event) {
	const [file] = event.target.files ?? []
	event.target.value = ""
	if (!file) return
	if (media.crop) Object.assign(cropper, { open: true, file })
	else upload(media.field, file)
}

async function addCatalogue(event) {
	const files = Array.from(event.target.files ?? [])
	event.target.value = ""
	if (!files.length) return
	uploadingField.value = CATALOGUE
	let uploaded = 0
	for (const file of files) {
		try {
			emit("update", await uploadTemplateMedia(props.detail.name, CATALOGUE, file.name, await readBase64(file)))
			uploaded++
		} catch (error) {
			toast.error("Upload Failed", `${file.name}: ${error?.message || "Could not upload"}`)
		}
	}
	uploadingField.value = ""
	if (uploaded) toast.success("Uploaded", getUploadedMessage(uploaded))
}

function askDelete(field, label, rows = null) {
	Object.assign(confirm, { open: true, loading: false, action: { field, rows }, ...getDeleteConfirm(label) })
}

function askBulkDelete() {
	if (!selected.value.size) return
	Object.assign(confirm, { open: true, loading: false, action: { field: CATALOGUE, rows: selectedCatalogueRows(images.value, selected.value), bulk: true }, ...getBulkDeleteConfirm(selected.value.size) })
}

async function runDelete() {
	const { field, rows, bulk } = confirm.action
	confirm.loading = true
	try {
		emit("update", await deleteTemplateMedia(props.detail.name, field, rows && JSON.stringify(rows)))
		toast.success("Deleted", bulk ? getDeletedMessage(rows.length) : "File deleted successfully")
	} catch (error) {
		toast.error("Delete Failed", error?.message || (bulk ? "Could not delete selected images" : "Could not delete file"))
	} finally {
		if (bulk) setSelecting(false)
		Object.assign(confirm, { open: false, loading: false })
	}
}

function setSelecting(value) {
	isSelecting.value = value
	selected.value = new Set()
}

function toggle(row) {
	const next = new Set(selected.value)
	if (!next.delete(row.image)) next.add(row.image)
	selected.value = next
}

async function drop(index) {
	const order = moveRow(images.value, drag.from, index)
	Object.assign(drag, { from: null, over: null })
	if (!order) return
	isReordering.value = true
	try {
		emit("update", await reorderCatalogueImages(props.detail.name, JSON.stringify(order)))
		toast.success("Reordered", "Catalogue images reordered")
	} catch (error) {
		toast.error("Reorder Failed", error?.message || "Could not reorder")
	} finally {
		isReordering.value = false
	}
}
</script>

<template>
	<section class="flex flex-col gap-3 rounded-lg border border-outline-gray-2 bg-surface-white p-4" data-template-media>
		<h3 class="text-base font-semibold text-ink-gray-9">Media</h3>
		<div v-for="media in MEDIA_FIELDS" :key="media.field" class="flex items-center gap-3" :data-media="media.field">
			<div class="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-md border border-outline-gray-2 bg-surface-gray-1">
				<img v-if="detail[media.field] && !media.isVideo" :src="detail[media.field]" :alt="media.title" class="size-full object-cover" />
				<Icon v-else :name="media.icon" :size="20" :class="detail[media.field] ? 'text-accent' : 'text-ink-gray-4'" />
			</div>
			<div class="min-w-0 flex-1">
				<p class="text-sm font-semibold text-ink-gray-9">{{ media.title }}</p>
				<p v-if="media.hint" class="text-xs text-ink-gray-5">{{ media.hint }}</p>
				<p v-else-if="media.isVideo && detail[media.field]" class="text-xs text-ink-green-3">Uploaded</p>
			</div>
			<div v-if="canEdit" class="flex items-center gap-1.5">
				<Button as="label" variant="outline" class="relative focus-within:ring-2 focus-within:ring-accent-ring" :class="isUploading && 'pointer-events-none opacity-50'">
					<input type="file" :accept="media.accept" :aria-label="`${detail[media.field] ? 'Replace' : 'Upload'} ${media.label}`" class="sr-only" :disabled="isUploading" @change="pick(media, $event)" />
					<Icon name="upload" :size="13" /><span class="max-sm:hidden">{{ detail[media.field] ? "Replace" : "Upload" }}</span>
				</Button>
				<Button v-if="detail[media.field]" variant="outline" :disabled="isUploading" :aria-label="`Delete ${media.label}`" @click="askDelete(media.field, media.label)">
					<Icon name="trash" :size="13" class="text-ink-red-4" />
				</Button>
			</div>
			<Spinner v-if="uploadingField === media.field" class="text-accent" />
		</div>

		<div class="flex flex-col gap-2" data-catalogue>
			<div class="flex flex-wrap items-center justify-between gap-2">
				<p class="text-sm font-semibold text-ink-gray-9">
					Catalogue Images
					<span v-if="isSelecting" class="ml-1 text-xs font-normal text-accent">({{ selected.size }} selected)</span>
				</p>
				<div v-if="canEdit" class="flex items-center gap-1.5">
					<template v-if="isSelecting">
						<Button variant="outline" :disabled="isUploading" @click="selected = new Set(images.map((row) => row.image))"><Icon name="checkSquare" :size="13" /><span class="max-sm:hidden">Select All</span></Button>
						<Button variant="solid" :disabled="!selected.size || isUploading" @click="askBulkDelete"><Icon name="trash" :size="13" />Delete{{ selected.size ? ` (${selected.size})` : "" }}</Button>
						<Button variant="outline" :disabled="isUploading" aria-label="Cancel selection" @click="setSelecting(false)"><Icon name="close" :size="13" /></Button>
					</template>
					<template v-else>
						<Button v-if="images.length" variant="outline" :disabled="isUploading" @click="setSelecting(true)"><Icon name="checkSquare" :size="13" /><span class="max-sm:hidden">Select</span></Button>
						<Button as="label" variant="outline" class="relative focus-within:ring-2 focus-within:ring-accent-ring" :class="isUploading && 'pointer-events-none opacity-50'">
							<input type="file" accept="image/*" multiple aria-label="Add catalogue images" class="sr-only" :disabled="isUploading" @change="addCatalogue" />
							<Icon name="plus" :size="13" />Add
						</Button>
					</template>
				</div>
			</div>
			<div v-if="images.length" class="grid grid-cols-3 gap-2 sm:grid-cols-4">
				<div
					v-for="(row, index) in images"
					:key="row.name"
					class="group relative aspect-square overflow-hidden rounded-md border-2 bg-surface-gray-1"
					:class="[
						isSelecting && selected.has(row.image) ? 'border-accent' : 'border-outline-gray-2',
						!isSelecting && drag.over === index && drag.from !== index && 'border-dashed border-accent',
						!isSelecting && drag.from === index && 'opacity-40',
						isSelecting && 'cursor-pointer',
					]"
					:draggable="canEdit && !isSelecting"
					data-catalogue-card
					@dragstart="drag.from = index"
					@dragover.prevent="drag.over = index"
					@dragleave="drag.over = null"
					@drop.prevent="!isSelecting && drop(index)"
					@dragend="Object.assign(drag, { from: null, over: null })"
					@click="isSelecting && toggle(row)"
				>
					<img :src="row.image" alt="Catalogue item" loading="lazy" class="size-full object-cover" />
					<template v-if="canEdit && isSelecting">
						<div v-if="selected.has(row.image)" class="absolute inset-0 bg-accent/15" />
						<span class="absolute top-1.5 left-1.5 flex size-5 items-center justify-center rounded border-2 border-outline-gray-3" :class="selected.has(row.image) ? 'bg-accent text-ink-white' : 'bg-surface-white/70'">
							<Icon v-if="selected.has(row.image)" name="check" :size="14" />
						</span>
					</template>
					<template v-else-if="canEdit">
						<span class="absolute top-1 left-1 cursor-grab rounded bg-surface-white/80 p-0.5 text-ink-gray-6 opacity-0 group-hover:opacity-100"><Icon name="grip" :size="14" /></span>
						<button type="button" class="absolute top-1 right-1 rounded bg-surface-red-5 p-1 text-ink-white opacity-0 group-hover:opacity-100 focus-visible:opacity-100" aria-label="Delete image" @click.stop="askDelete(CATALOGUE, 'Image', [row.name])">
							<Icon name="trash" :size="12" />
						</button>
					</template>
				</div>
			</div>
			<Spinner v-if="isReordering || uploadingField === CATALOGUE" class="mx-auto text-accent" />
			<p v-else-if="!images.length" class="text-sm text-ink-gray-5">No catalogue images</p>
		</div>

		<ImageCropper v-model:open="cropper.open" :file="cropper.file" @crop="upload('image', $event)" />
		<Dialog v-model:open="confirm.open" :title="confirm.title" :description="confirm.message" size="sm">
			<template #actions>
				<Button variant="ghost" :disabled="confirm.loading" @click="confirm.open = false">Cancel</Button>
				<Button variant="danger" :loading="confirm.loading" data-confirm-delete @click="runDelete">Delete</Button>
			</template>
		</Dialog>
	</section>
</template>
