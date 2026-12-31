<script setup>
import { computed } from "vue"
import IconButton from "@/components/common/IconButton.vue"
import { getExportButtons, useReportExport } from "./export"

/** Fusion's FReportExportActions: one icon button per format, exporting what the screen shows.
 * Stays mounted across re-runs, so a running export still downloads. */
const props = defineProps({
	requestId: { type: String, default: "" },
	formats: { type: Array, default: () => [] },
	viewRows: { type: Number, required: true },
	reportRows: { type: Number, required: true },
	isGrouped: Boolean,
	getView: { type: Function, required: true },
})

const { state, start } = useReportExport()
const buttons = computed(() => getExportButtons(props.formats, props.viewRows))
const isBusy = computed(() => ["requesting", "queued", "running"].includes(state.status))

function exportRows(fileFormat) {
	start({ requestId: props.requestId, fileFormat, isGrouped: props.isGrouped, reportRows: props.reportRows, getView: props.getView })
}
</script>

<template>
	<div v-if="viewRows && buttons.length" class="flex items-center gap-2" data-report-export>
		<IconButton
			v-for="button in buttons"
			:key="button.format"
			:icon="button.icon"
			:label="button.limit || button.label"
			:loading="isBusy && state.fileFormat === button.format"
			:disabled="isBusy || Boolean(button.limit)"
			:data-export-format="button.format"
			@click="exportRows(button.format)"
		/>
	</div>
</template>
