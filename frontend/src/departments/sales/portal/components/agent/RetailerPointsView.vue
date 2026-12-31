<script setup>
import { ref } from "vue"
import RunReportView from "@/components/report/RunReportView.vue"
import RetailerRequestsDialog from "./RetailerRequestsDialog.vue"

/** Agent > Retailer: the points report; a Summary row opens that customer's "Retailer Point Requests". */
defineProps({ config: { type: Object, required: true } })
const requests = ref([])
const isOpen = ref(false)
// Fusion keeps this tab's filters in memory: dialogs retain them, a page reload resets them.
const baseFilters = {}

function openRequests(row) {
	requests.value = String(row.request_ids || "").split(",").filter(Boolean)
	isOpen.value = requests.value.length > 0
}
</script>

<template>
	<div class="flex min-h-0 flex-col">
		<RunReportView class="min-h-0 flex-1" :config="config" :base-filters="baseFilters" @row-click="openRequests" />
		<RetailerRequestsDialog v-if="isOpen" :key="requests.join()" v-model:open="isOpen" :requests="requests" />
	</div>
</template>
