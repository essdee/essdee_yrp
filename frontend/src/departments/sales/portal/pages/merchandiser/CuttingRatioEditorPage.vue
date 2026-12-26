<script setup>
import { computed, ref, useTemplateRef } from "vue"
import { useRoute, useRouter } from "vue-router"
import PageHeader from "@/components/layout/PageHeader.vue"
import CrcEditorHeader from "@/components/merchandiser/CrcEditorHeader.vue"
import CrcFinalRatioConfirmDialog from "@/components/merchandiser/CrcFinalRatioConfirmDialog.vue"
import CrcRatioGrid from "@/components/merchandiser/CrcRatioGrid.vue"
import CrcScreenshotView from "@/components/merchandiser/CrcScreenshotView.vue"
import { getEditorError, toInputDate } from "@/components/merchandiser/crc"
import { useCrcEditor } from "@/components/merchandiser/useCrcEditor"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { fromSalesRouteName } from "@/router/sales-route-names"
import { useToastStore } from "@/stores/toast"
import { captureScreenshot } from "@/utils/screenshot"

/** Fusion MerchandiserEditorView: a new Cutting Ratio from the item's sales, order and stock figures, or
 * an existing one to edit; Create / Update with the "Existing Final Ratio Found" confirmation. */
const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const editor = useCrcEditor()
const screenshot = useTemplateRef("screenshot")
const isNew = computed(() => fromSalesRouteName(route.name) === "merchandiser-new")
const conflicts = ref([])
const isConfirmOpen = ref(false)
const header = editor.header

const goBack = () => router.push({ name: "merchandiser" })

function validate() {
	const error = getEditorError(header)
	if (error) toast.warn("Validation", error)
	return !error
}

async function fetchSource() {
	if (validate()) await editor.fetchSource()
}

async function refreshSource() {
	if (!validate()) return
	await editor.fetchSource({ keepInputs: true })
	toast.success("Refreshed", "Sales / order / stock figures reloaded")
}

async function persist() {
	isConfirmOpen.value = false
	try {
		await editor.save()
	} catch {
		return // the API toast shows why
	}
	toast.success("Saved", isNew.value ? "Cutting Ratio created successfully" : "Cutting Ratio updated")
	goBack()
}

async function save() {
	if (!validate()) return
	if (!editor.hasTable.value || editor.isStale.value) return toast.warn("Cannot save", "Please fetch item details first")
	if (header.is_final_ratio) {
		conflicts.value = await editor.getFinalRatios()
		if (conflicts.value.length) {
			isConfirmOpen.value = true
			return
		}
	}
	await persist()
}

function setField(name, value) {
	header[name] = value
	editor.isDirty.value = true
}

if (isNew.value) {
	const start = new Date()
	start.setFullYear(start.getFullYear() - 1)
	Object.assign(header, { start_date: toInputDate(start), end_date: toInputDate(new Date()) })
} else {
	editor.load(route.params.name).catch(goBack)
}
</script>

<template>
	<div class="flex h-full min-h-0 flex-col bg-surface-cards" data-crc-editor>
		<PageHeader :title="isNew ? 'New Cutting Ratio' : editor.name.value || 'Cutting Ratio'" back-label="Back" icon="scissors" @back="goBack">
			<template #subtitle>
				<IndicatorPill class="mt-0.5" :label="header.is_final_ratio ? 'Final Ratio' : 'Draft'" :color="header.is_final_ratio ? 'green' : 'gray'" />
			</template>
			<template v-if="!isNew" #actions>
				<Button variant="outline" :disabled="!editor.hasTable.value" data-crc-screenshot @click="captureScreenshot(screenshot?.root)">
					<Icon name="camera" :size="14" /><span class="hidden sm:inline">Screenshot</span>
				</Button>
			</template>
		</PageHeader>
		<CrcEditorHeader
			:header="header"
			:is-new="isNew"
			:has-table="editor.hasTable.value"
			:is-fetching="editor.isFetching.value"
			@field="setField"
			@fetch="fetchSource"
			@refresh="refreshSource"
			@plan-qty="editor.setPlanQty"
			@calculation-based-on="editor.setCalculationBasedOn"
			@manually-round="editor.setManuallyRound"
			@final-ratio="setField('is_final_ratio', $event)"
		/>
		<div class="relative min-h-0 flex-1 overflow-auto px-4 py-3 max-md:px-3">
			<div v-if="editor.isFetching.value || editor.isSaving.value" class="absolute inset-0 z-20 grid place-items-center bg-surface-cards/70" aria-busy="true">
				<span class="flex items-center gap-2 text-sm text-ink-gray-6"><Spinner />Working...</span>
			</div>
			<div v-if="!editor.hasTable.value && !editor.isFetching.value" class="flex flex-col items-center gap-2 py-16 text-center" data-crc-empty>
				<Icon name="scissors" :size="48" class="text-ink-gray-3" />
				<p class="text-base font-semibold text-ink-gray-8">{{ isNew ? "Set Item and date range to begin" : "No data" }}</p>
				<p class="text-sm text-ink-gray-6">
					{{ isNew ? "Pick an item, choose a date range, then click Fetch Item Details to load sales / order / stock figures." : "Cutting Ratio could not be loaded." }}
				</p>
			</div>
			<template v-else-if="editor.hasTable.value">
				<CrcRatioGrid
					:crc="editor.crc"
					:header="header"
					:item-detail="editor.itemDetail.value"
					@add-stock-child="editor.addStockChild"
					@remove-stock-child="editor.removeStockChild"
					@update-stock-child-qty="editor.setStockChildQty"
					@update-stock-child-lot="editor.setStockChildLot"
					@update-manually-rounded="editor.setManuallyRounded"
				/>
				<Textarea v-model="header.comments" class="mt-3" label="Comments" :rows="2" placeholder="Notes for this cutting ratio..." />
			</template>
		</div>
		<footer v-if="editor.hasTable.value" class="flex justify-end gap-2 border-t border-outline-gray-1 bg-surface-gray-1 px-4 py-3">
			<Button variant="outline" @click="goBack"><Icon name="close" :size="14" />Clear</Button>
			<Button variant="solid" :loading="editor.isSaving.value || editor.isCheckingFinalRatio.value" data-crc-save @click="save">
				<Icon name="save" :size="14" />{{ isNew ? "Create" : "Update" }}
			</Button>
		</footer>
		<CrcScreenshotView ref="screenshot" :crc="editor.crc" :header="header" :item-detail="editor.itemDetail.value" :name="editor.name.value" />
		<CrcFinalRatioConfirmDialog v-model:open="isConfirmOpen" :conflicts="conflicts" :saving="editor.isSaving.value" @confirm="persist" />
	</div>
</template>
