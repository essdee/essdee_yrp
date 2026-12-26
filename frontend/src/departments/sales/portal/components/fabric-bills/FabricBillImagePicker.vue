<script setup>
import { useTemplateRef } from "vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"

/** Two large buttons: the phone camera, or several photos from the gallery; emits the picked files. */
defineProps({ disabled: Boolean, loading: Boolean })
const emit = defineEmits(["pick"])
const cameraInput = useTemplateRef("cameraInput")
const galleryInput = useTemplateRef("galleryInput")

function pick(event) {
	const files = [...(event.target.files ?? [])]
	event.target.value = ""
	if (files.length) emit("pick", files)
}
</script>

<template>
	<div class="grid grid-cols-2 gap-2">
		<Button variant="solid" class="min-h-12" :disabled="disabled" :loading="loading" data-fabric-bill-camera @click="cameraInput.click()"><Icon name="camera" :size="18" />Take photo</Button>
		<Button class="min-h-12" :disabled="disabled || loading" data-fabric-bill-gallery @click="galleryInput.click()"><Icon name="image" :size="18" />Gallery</Button>
		<input ref="cameraInput" type="file" accept="image/*" capture="environment" multiple class="hidden" data-fabric-bill-camera-input @change="pick" />
		<input ref="galleryInput" type="file" accept="image/*" multiple class="hidden" data-fabric-bill-gallery-input @change="pick" />
	</div>
</template>
