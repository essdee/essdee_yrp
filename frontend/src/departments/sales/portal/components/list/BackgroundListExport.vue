<script setup>
import { computed, ref } from "vue"
import IconButton from "@/components/common/IconButton.vue"
import { useReportExport } from "@/components/report/export"
import { useReportRun } from "@/components/report/useReportRun"
import { useToastStore } from "@/stores/toast"

const props = defineProps({
	report: { type: String, required: true },
	filters: { type: Object, required: true },
	formats: { type: Array, required: true },
})
const toast = useToastStore()
const format = ref(null)
const exporter = useReportExport()
const reportRun = useReportRun(props.report, exportResult)
const busy = computed(() => ["submitting", "queued", "running", "loading"].includes(reportRun.state.status)
	|| ["requesting", "queued", "running"].includes(exporter.state.status))

/** The run's POST gave its export formats; the export request checks the row limit, so no rows are read here. */
async function exportResult(run) {
	if (!run.export_formats?.includes(format.value)) return toast.warn("Export unavailable", "You do not have permission to export this report in the selected format.")
	await exporter.start({ requestId: run.request_id, fileFormat: format.value, isGrouped: false })
}

function start(fileFormat) {
	if (busy.value) return
	format.value = fileFormat
	return reportRun.run({ ...props.filters }, { force: true })
}
</script>

<template>
	<div class="flex flex-wrap items-center gap-2" data-background-list-export>
		<IconButton
			v-for="fileFormat in formats"
			:key="fileFormat"
			icon="fileDown"
			:label="`All rows ${fileFormat.toUpperCase()}`"
			:disabled="busy"
			:loading="busy && format === fileFormat"
			@click="start(fileFormat)"
		/>
		<span v-if="busy" class="text-xs text-ink-gray-5" role="status">Preparing all matching rows…</span>
		<span v-if="reportRun.state.status === 'failed'" class="text-xs text-ink-red-4" role="alert">{{ reportRun.state.error?.message || 'Could not prepare the export.' }}</span>
	</div>
</template>
