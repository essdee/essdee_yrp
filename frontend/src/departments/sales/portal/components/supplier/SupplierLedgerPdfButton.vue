<script setup>
import { ref } from "vue"
import { downloadSupplierLedger, getLedgerFilename } from "@/api/supplier"
import { handleApiError } from "@/api/client"
import { validateFilters } from "@/components/list/filters"
import { toReportFilters } from "@/components/report/view"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import { supplierLedgerReport } from "@/config/reports/supplier"
import { useToastStore } from "@/stores/toast"

/** Fusion's Supplier Ledger "Ledger PDF": the chosen supplier's statement of account for the period. */
const props = defineProps({ values: { type: Object, required: true } })
const toast = useToastStore()
const isDownloading = ref(false)

async function download() {
	const error = props.values.supplier ? validateFilters(supplierLedgerReport.filters, props.values) : "Select The Supplier"
	if (error) return toast.warn("Supplier ledger", error)
	const filters = toReportFilters(supplierLedgerReport.filters, props.values)
	isDownloading.value = true
	try {
		await downloadSupplierLedger(filters)
		toast.success("Download Complete", `${getLedgerFilename(filters.supplier)} has been downloaded.`)
	} catch (error) {
		handleApiError(error)
	} finally {
		isDownloading.value = false
	}
}
</script>

<template>
	<Button variant="outline" :loading="isDownloading" :disabled="!values.supplier" data-ledger-pdf @click="download">
		<Icon v-if="!isDownloading" name="download" :size="14" />
		Ledger PDF
	</Button>
</template>
