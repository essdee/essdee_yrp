<script setup>
import { ref } from "vue"
import { downloadInventoryReport } from "@/api/audit"
import { handleApiError } from "@/api/client"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"

/** The Physical Stock Verification letter as a PDF: one location, or every location when `supplier` is empty. */
const props = defineProps({
	audit: { type: String, required: true },
	supplier: { type: String, default: "" },
	period: { type: String, default: "" },
	locationName: { type: String, default: "" },
	label: { type: String, default: "Download report" },
	variant: { type: String, default: "outline" },
})
const isDownloading = ref(false)

async function download() {
	isDownloading.value = true
	try {
		await downloadInventoryReport({ name: props.audit, supplier: props.supplier || undefined, period: props.period, locationName: props.locationName })
	} catch (error) {
		handleApiError(error)
	} finally {
		isDownloading.value = false
	}
}
</script>

<template>
	<Button :variant="variant" :loading="isDownloading" data-audit-report @click.stop="download">
		<Icon v-if="!isDownloading" name="download" :size="14" />{{ label }}
	</Button>
</template>
