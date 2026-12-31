<script setup>
import { ref } from "vue"
import RunReportView from "@/components/report/RunReportView.vue"
import VisitDialog from "./VisitDialog.vue"

/** Visit Details: the report, and Fusion's visit dialog for a row clicked in List View. */
defineProps({ config: { type: Object, required: true } })
const visit = ref("")
const isOpen = ref(false)

function openVisit(row) {
	visit.value = row.visit
	isOpen.value = true
}
</script>

<template>
	<div class="flex min-h-0 flex-col">
		<RunReportView class="min-h-0 flex-1" :config="config" @row-click="openVisit" />
		<VisitDialog v-if="visit" :key="visit" v-model:open="isOpen" :name="visit" />
	</div>
</template>
