<script setup>
import { ref, watch } from "vue"
import { getPackingSlipSummary } from "@/api/packing-slips"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import { localDateTime } from "@/components/orders/editor"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import { useToastStore } from "@/stores/toast"
import { downloadList } from "@/api/reports"
import { getSummaryExport } from "./summary-export"

/** Fusion PackingSlipSummaryDialog: the selected slips' quantities added up per item. */
const props = defineProps({ packingSlips: { type: Array, default: () => [] } })
const open = defineModel("open", { type: Boolean, default: false })

const toast = useToastStore()
const loading = ref(false)
const exporting = ref(false)
const grid = ref(null)
const includeSchemeItems = ref(false)

async function load() {
	if (!props.packingSlips.length) return
	loading.value = true
	grid.value = null
	try {
		grid.value = await getPackingSlipSummary(props.packingSlips, includeSchemeItems.value)
	} catch (error) {
		toast.error("Summary Failed", error?.message || "Could not load packing summary")
	} finally {
		loading.value = false
	}
}

async function exportSummary() {
	const { columns, rows } = getSummaryExport(grid.value)
	exporting.value = true
	try {
		await downloadList({ title: `Packing_Slip_Summary_${localDateTime().date}`, sheetTitle: "Summary", fileFormat: "xlsx", columns, rows })
	} catch (error) {
		toast.error("Export Failed", error?.message || "Could not export the summary")
	} finally {
		exporting.value = false
	}
}

watch(open, (value) => {
	if (!value) return
	includeSchemeItems.value = false
	load()
})
</script>

<template>
	<Dialog v-model:open="open" title="Summarized Packing Breakdown" size="xl">
		<div class="grid gap-2" data-summary>
			<label class="flex items-center gap-2 text-sm font-medium text-ink-gray-8">
				<input v-model="includeSchemeItems" type="checkbox" class="checkbox" :disabled="loading" @change="load" />
				Include scheme items
			</label>
			<p class="mb-1 text-xs text-ink-gray-5">This changes the report only. Packing Slip box counts always exclude scheme items.</p>
			<p v-if="loading" class="py-8 text-center text-sm text-ink-gray-5" aria-busy="true">Loading packing summary…</p>
			<ItemSizeGrid v-else-if="grid?.groups?.length" :grid="grid" set="original" quantity-label="Total Boxes" compact />
		</div>
		<template #footer>
			<Button variant="outline" :disabled="loading || !grid?.groups?.length" :loading="exporting" @click="exportSummary"><Icon name="download" :size="14" />Download XLSX</Button>
			<Button variant="outline" @click="open = false">Close</Button>
		</template>
	</Dialog>
</template>
