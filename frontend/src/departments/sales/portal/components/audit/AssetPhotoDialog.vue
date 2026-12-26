<script setup>
import { ref } from "vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import { useToastStore } from "@/stores/toast"
import { saveFile } from "@/utils/download"

/** Full-size photo viewer dialog with a Download button for asset thumbnails and verification proof photos. */
const props = defineProps({
	photo: { type: Object, default: null },
})
const emit = defineEmits(["close"])
const toast = useToastStore()
const isDownloading = ref(false)

async function download() {
	if (!props.photo?.url || isDownloading.value) return
	isDownloading.value = true
	try {
		const fallback = props.photo.url.split("/").pop() || "photo.jpg"
		await saveFile(props.photo.url, props.photo.name || fallback)
	} catch (err) {
		toast.error("Download failed", err?.message || "Could not download the photo")
	} finally {
		isDownloading.value = false
	}
}
</script>

<template>
	<Dialog
		:open="Boolean(photo)"
		:title="photo?.name || 'Photo'"
		size="document"
		@update:open="(open) => !open && emit('close')"
	>
		<div v-if="photo" class="flex flex-col items-center gap-2" data-asset-photo-viewer>
			<img
				:src="photo.url"
				:alt="photo.name || 'Photo'"
				class="mx-auto max-h-[70dvh] w-auto max-w-full rounded-md object-contain"
				data-asset-photo-viewer-img
			/>
			<p v-if="photo.owner_name" class="text-xs text-ink-gray-5">Added by {{ photo.owner_name }}</p>
		</div>
		<template #actions>
			<Button
				variant="outline"
				:loading="isDownloading"
				data-asset-photo-download
				@click="download"
			>
				<Icon name="download" :size="14" />Download
			</Button>
			<Button variant="solid" data-asset-photo-close @click="emit('close')">Close</Button>
		</template>
	</Dialog>
</template>
