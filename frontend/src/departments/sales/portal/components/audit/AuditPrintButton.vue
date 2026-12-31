<script setup>
import { ref } from "vue"
import { downloadPrint } from "@/api/audit"
import { handleApiError } from "@/api/client"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"

/** A process audit or a finding as a PDF in its print format. */
const props = defineProps({
	doctype: { type: String, required: true },
	name: { type: String, required: true },
	label: { type: String, default: "Download report" },
})
const isDownloading = ref(false)

async function download() {
	isDownloading.value = true
	try {
		await downloadPrint(props.doctype, props.name)
	} catch (error) {
		handleApiError(error)
	} finally {
		isDownloading.value = false
	}
}
</script>

<template>
	<Button variant="outline" :loading="isDownloading" data-audit-print @click.stop="download">
		<Icon v-if="!isDownloading" name="download" :size="14" />{{ label }}
	</Button>
</template>
