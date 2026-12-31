<script setup>
import { computed, ref } from "vue"
import ListTabs from "@/components/list/ListTabs.vue"
import Dialog from "@/components/ui/Dialog.vue"
import RunReportView from "./RunReportView.vue"

/** A report row's drill-down (Fusion PendingItemDetailDialog): another server report with fixed filters.
 * `modes` are Fusion's dialog tabs, each adding its own filters and optionally its own `report` config
 * (Customer Wise / Packing Slip Wise Packed). */
const props = defineProps({
	config: { type: Object, required: true },
	title: { type: String, required: true },
	filters: { type: Object, required: true },
	modes: { type: Array, default: () => [] },
})
const open = defineModel("open", { type: Boolean, default: false })
const mode = ref(props.modes[0]?.key ?? "")
const current = computed(() => props.modes.find((item) => item.key === mode.value))
const modeFilters = computed(() => ({ ...props.filters, ...(current.value?.filters ?? {}) }))
</script>

<template>
	<Dialog v-model:open="open" :title="title" size="full">
		<div class="flex h-full min-h-0 flex-col gap-3">
			<ListTabs v-if="modes.length" v-model="mode" :tabs="modes" :counts="{}" />
			<RunReportView :key="mode" class="min-h-[50dvh]" :config="current?.report ?? config" :base-filters="modeFilters" />
		</div>
	</Dialog>
</template>
