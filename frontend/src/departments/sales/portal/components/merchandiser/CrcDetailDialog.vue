<script setup>
import { computed, useTemplateRef, watch } from "vue"
import { useRouter } from "vue-router"
import { formatDate, formatNumber } from "@/components/list/format"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { can } from "@/permissions"
import { captureScreenshot } from "@/utils/screenshot"
import CrcScreenshotView from "./CrcScreenshotView.vue"
import { getOutputGrid, getOutputRows } from "./crc"
import { useCrcEditor } from "./useCrcEditor"

/** Fusion CrcDetailDialog: the ratio's period, status, planned and output quantity, the final cutting
 * output, comments, Screenshot and (Merchandiser) Open Editor. */
const { name, isOpen } = useRouteDocument()
const router = useRouter()
const editor = useCrcEditor()
const screenshot = useTemplateRef("screenshot")
const canEdit = computed(() => can("routePolicies.merchandiserEdit"))

const outputRows = computed(() => getOutputRows(editor.crc, editor.header))
const outputGrid = computed(() => getOutputGrid(editor.itemDetail.value, outputRows.value, editor.header.item))
const totalOutput = computed(() => outputRows.value.reduce((total, row) => total + Number(row.total || 0), 0))
const facts = computed(() => [
	["Item", editor.header.item || "—"],
	["Period", `${formatDate(editor.header.start_date)} – ${formatDate(editor.header.end_date)}`],
	["Lot", editor.header.lot || "—"],
	["Calculated From", editor.header.calculation_based_on || "Sales"],
	["Planned Quantity", formatNumber(editor.header.plan_qty)],
	["Output Quantity", formatNumber(totalOutput.value)],
])

function openEditor() {
	router.push({ name: "merchandiser-edit", params: { name: name.value } })
}

watch(
	name,
	(value) => {
		editor.reset()
		if (value) editor.load(value).catch(() => {})
	},
	{ immediate: true },
)
</script>

<template>
	<Dialog v-model:open="isOpen" title="Cutting Ratio Details" icon="percent" size="xl">
		<p v-if="editor.isFetching.value" class="py-10 text-center text-sm text-ink-gray-5" aria-busy="true">Loading Cutting Ratio...</p>
		<div v-else-if="editor.itemDetail.value" class="flex flex-col gap-4" data-crc-detail>
			<div class="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-outline-gray-2 bg-outline-gray-2 lg:grid-cols-4">
				<div class="bg-surface-cards p-3">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">CRC</p>
					<p class="mt-0.5 text-sm font-semibold text-ink-gray-9">{{ editor.name.value }}</p>
				</div>
				<div class="bg-surface-cards p-3">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Status</p>
					<IndicatorPill class="mt-1" :label="editor.header.is_final_ratio ? 'Final' : 'Draft'" :color="editor.header.is_final_ratio ? 'green' : 'gray'" />
				</div>
				<div v-for="[label, value] in facts" :key="label" class="bg-surface-cards p-3">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">{{ label }}</p>
					<p class="mt-0.5 text-sm font-semibold text-ink-gray-9 tabular-nums">{{ value }}</p>
				</div>
			</div>
			<section class="overflow-hidden rounded-md border border-outline-gray-2">
				<div class="flex items-center justify-between border-b border-outline-gray-2 bg-surface-gray-1 px-3 py-2">
					<div>
						<h3 class="text-sm font-semibold text-ink-gray-8">Final cutting output</h3>
						<p class="text-[11px] text-ink-gray-5">{{ editor.header.is_manually_round ? "Manually rounded quantities" : "Rounded quantities" }}</p>
					</div>
					<span class="text-xs font-semibold text-ink-gray-9">{{ formatNumber(totalOutput) }} boxes</span>
				</div>
				<div class="max-h-[45vh] overflow-auto p-2" data-crc-output>
					<ItemSizeGrid v-if="outputGrid.groups.length" :grid="outputGrid" :sortable="false" quantity-label="Total" compact>
						<template #cell="{ value }">{{ formatNumber(value || 0) }}</template>
					</ItemSizeGrid>
					<p v-else class="p-8 text-center text-xs text-ink-gray-5">No calculated output is available.</p>
				</div>
			</section>
			<div v-if="editor.header.comments" class="rounded-md border border-outline-gray-2 bg-surface-gray-1 px-3 py-2.5">
				<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Comments</p>
				<p class="mt-1 text-sm whitespace-pre-wrap text-ink-gray-8">{{ editor.header.comments }}</p>
			</div>
			<CrcScreenshotView ref="screenshot" :crc="editor.crc" :header="editor.header" :item-detail="editor.itemDetail.value" :name="editor.name.value" />
		</div>
		<template #actions>
			<Button variant="outline" @click="isOpen = false">Close</Button>
			<Button variant="outline" :disabled="editor.isFetching.value || !editor.itemDetail.value" data-crc-screenshot @click="captureScreenshot(screenshot?.root)">
				<Icon name="camera" :size="14" />Screenshot
			</Button>
			<Button v-if="canEdit" variant="solid" data-crc-open-editor @click="openEditor"><Icon name="pencil" :size="14" />Open Editor</Button>
		</template>
	</Dialog>
</template>
