<script setup>
import { nextTick, onBeforeUnmount, useTemplateRef, watch } from "vue"
import Cropper from "cropperjs"
import "cropperjs/dist/cropper.min.css"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import { croppedFile } from "./media"

/** Fusion ImageCropper: free crop, zoom and rotate, then an 800 x 800 JPEG at quality 0.85. */
const props = defineProps({ file: { type: File, default: null } })
const emit = defineEmits(["crop"])
const open = defineModel("open", { type: Boolean, default: false })
const image = useTemplateRef("image")
const OUTPUT_SIZE = 800
const QUALITY = 0.85
let cropper = null
let objectUrl = null

function destroy() {
	cropper?.destroy()
	cropper = null
	if (objectUrl) URL.revokeObjectURL(objectUrl)
	objectUrl = null
}

async function start() {
	destroy()
	await nextTick()
	if (!image.value || !props.file) return
	objectUrl = URL.createObjectURL(props.file)
	image.value.src = objectUrl
	cropper = new Cropper(image.value, { viewMode: 1, dragMode: "move", autoCropArea: 0.9, background: false, highlight: false })
}

function save() {
	const canvas = cropper?.getCroppedCanvas({ width: OUTPUT_SIZE, height: OUTPUT_SIZE, imageSmoothingEnabled: true, imageSmoothingQuality: "high" })
	canvas?.toBlob(
		(blob) => {
			if (!blob) return
			emit("crop", croppedFile(blob, props.file.name))
			open.value = false
		},
		"image/jpeg",
		QUALITY,
	)
}

const zoom = (step) => cropper?.zoom(step)
const rotate = () => cropper?.rotate(90)

watch(() => [open.value, props.file], ([isOpen, file]) => (isOpen && file ? start() : destroy()))
onBeforeUnmount(destroy)
</script>

<template>
	<Dialog v-model:open="open" title="Crop Thumbnail" icon="crop" size="md">
		<div class="max-h-[50vh] overflow-hidden bg-surface-gray-2" data-image-cropper>
			<img ref="image" alt="" class="block max-w-full" />
		</div>
		<template #footer>
			<div class="flex w-full items-center justify-between gap-2">
				<div class="flex items-center gap-1.5">
					<Button variant="ghost" title="Zoom in" aria-label="Zoom in" @click="zoom(0.1)"><Icon name="zoomIn" :size="16" /></Button>
					<Button variant="ghost" title="Zoom out" aria-label="Zoom out" @click="zoom(-0.1)"><Icon name="zoomOut" :size="16" /></Button>
					<Button variant="ghost" title="Rotate 90°" aria-label="Rotate 90°" @click="rotate"><Icon name="rotateCw" :size="16" /></Button>
				</div>
				<div class="flex items-center gap-2">
					<Button variant="outline" @click="open = false">Cancel</Button>
					<Button variant="solid" data-crop-save @click="save">Crop &amp; Save</Button>
				</div>
			</div>
		</template>
	</Dialog>
</template>
