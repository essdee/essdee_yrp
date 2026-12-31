<script setup>
import { ref } from "vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import { downloadOutstandingPdf } from "./outstanding-pdf"

/** Fusion's Party Outstanding "Ledger PDF": the chosen customer's receivables statement. */
const props = defineProps({ values: { type: Object, required: true } })
const isDownloading = ref(false)

async function download() {
	isDownloading.value = true
	try {
		await downloadOutstandingPdf(props.values.customer)
	} finally {
		isDownloading.value = false
	}
}
</script>

<template>
	<Button variant="outline" :loading="isDownloading" :disabled="!values.customer" data-ledger-pdf @click="download">
		<Icon v-if="!isDownloading" name="download" :size="14" />
		Ledger PDF
	</Button>
</template>
