<script setup>
import { computed, onMounted, ref, watch } from "vue"
import { getRecommendationGrid, getRecommendations, rebuildRecommendations } from "@/api/recommendations"
import CustomerName from "@/components/customer/CustomerName.vue"
import { formatDate, formatNumber } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { useRecommendationsStore } from "@/stores/recommendations"
import { useToastStore } from "@/stores/toast"
import { getQueueFilters, loadQueue, tierTone } from "./queue"
import RecommendationGrid from "./RecommendationGrid.vue"

/** Fusion PackingSlipRecommendationQueue: one customer at a time, best size coverage first. */
const props = defineProps({
	salesPartner: { type: String, default: "" },
	orderType: { type: String, default: "" },
	customers: { type: Array, default: () => [] },
	/** Recommend only from the stock of these warehouses; empty is every dispatch location. */
	warehouses: { type: Array, default: () => [] },
	canManage: Boolean,
	canApply: Boolean,
})
const emit = defineEmits(["accept"])

const store = useRecommendationsStore()
const toast = useToastStore()
const queue = ref([])
const index = ref(0)
const grid = ref({ items: [], size_types: {} })
const isLoading = ref(false)
const isGridLoading = ref(false)
const error = ref("")
const gridError = ref("")
const isRebuilding = ref(false)
let queueToken = 0
let gridToken = 0

const current = computed(() => queue.value[index.value] ?? null)

async function load() {
	const token = ++queueToken
	isLoading.value = true
	error.value = ""
	try {
		const filters = getQueueFilters({ customers: props.customers, salesPartner: props.salesPartner, orderType: props.orderType })
		const rows = await loadQueue((pageFilters, page) => getRecommendations(pageFilters, { ...page, warehouses: props.warehouses }), filters)
		if (token !== queueToken) return
		queue.value = rows
		index.value = 0
		if (rows.length) await loadGrid()
	} catch (requestError) {
		if (token === queueToken) error.value = requestError?.message || "Could not load recommendations"
	} finally {
		if (token === queueToken) isLoading.value = false
	}
}

async function loadGrid() {
	if (!current.value) return
	const token = ++gridToken
	isGridLoading.value = true
	gridError.value = ""
	grid.value = { items: [], size_types: {} }
	try {
		const response = await getRecommendationGrid(current.value.customer, props.warehouses)
		if (token === gridToken) grid.value = response
	} catch (requestError) {
		if (token === gridToken) gridError.value = requestError?.message || "Could not load this customer"
	} finally {
		if (token === gridToken) isGridLoading.value = false
	}
}

function move(step) {
	const next = index.value + step
	if (next < 0 || next >= queue.value.length) return
	index.value = next
	loadGrid()
}

async function rebuild() {
	isRebuilding.value = true
	try {
		await rebuildRecommendations()
		toast.success("Rebuild queued", "Refresh recommendations in a moment.")
	} catch (requestError) {
		toast.error("Rebuild failed", requestError?.message || "Unable to queue recommendation rebuild")
	} finally {
		isRebuilding.value = false
	}
}

function accept() {
	if (!props.canApply || !current.value?.customer) return
	store.accept(current.value.customer, current.value.name || null, [...props.warehouses])
	emit("accept", current.value.customer)
}

watch(() => [props.salesPartner, props.orderType, props.customers, props.warehouses], load, { deep: true })
onMounted(load)
</script>

<template>
	<div class="rounded-md border border-outline-gray-2 bg-surface-cards p-3" data-recommendation-queue>
		<div v-if="isLoading" class="p-8 text-center text-sm text-ink-gray-5" role="status">Loading recommendations…</div>
		<div v-else-if="error" class="p-6 text-center">
			<p class="text-sm text-ink-red-4" role="alert">{{ error }}</p>
			<Button class="mt-3" variant="outline" @click="load">Retry</Button>
		</div>
		<div v-else-if="!current" class="p-6 text-center">
			<p class="text-sm text-ink-gray-5">No recommendations are currently available.</p>
			<Button v-if="canManage" class="mt-3" variant="solid" :loading="isRebuilding" @click="rebuild">
				<Icon v-if="!isRebuilding" name="refresh" :size="14" />Rebuild Recommendations
			</Button>
		</div>
		<template v-else>
			<div class="mb-3 flex flex-wrap items-start gap-2 border-b border-outline-gray-1 pb-3">
				<div class="min-w-[220px] flex-1">
					<CustomerName :customer="current.customer" :label="current.customer_name" />
					<p class="text-xs text-ink-gray-5">{{ current.customer }}</p>
				</div>
				<IndicatorPill v-if="current.recommendation_tier" :label="current.recommendation_tier" :color="tierTone(current.recommendation_tier)" />
				<span v-if="current.weightage_score != null" class="text-xs text-ink-gray-5">Score {{ Math.round(current.weightage_score) }}/100</span>
				<span v-if="current.size_coverage != null" class="text-xs font-medium text-ink-gray-8">Size coverage {{ Math.round(current.size_coverage) }}%</span>
				<span v-if="current.oldest_order_date" class="text-xs text-ink-gray-5">Oldest order {{ formatDate(current.oldest_order_date) }}</span>
				<span class="text-xs text-ink-gray-5">{{ index + 1 }} of {{ queue.length }}</span>
			</div>

			<div v-if="isGridLoading" class="p-8 text-center text-sm text-ink-gray-5" role="status">Loading item grid…</div>
			<div v-else-if="gridError" class="p-6 text-center text-sm text-ink-red-4" role="alert">{{ gridError }}</div>
			<RecommendationGrid v-else :items="grid.items" :size-types="grid.size_types" />

			<div class="mt-3 flex flex-wrap items-center justify-between gap-2">
				<div class="flex gap-2">
					<Button variant="outline" :disabled="index === 0" @click="move(-1)"><Icon name="chevronLeft" :size="14" />Previous</Button>
					<Button variant="outline" :disabled="index >= queue.length - 1" @click="move(1)">Next<Icon name="chevronRight" :size="14" /></Button>
				</div>
				<div class="text-right">
					<p class="text-sm font-semibold text-ink-gray-9">{{ formatNumber(current.total_boxes || 0) }} boxes recommended</p>
					<Button v-if="canApply" class="mt-1 border-surface-green-3 bg-surface-green-3 text-ink-white" :disabled="isGridLoading || Boolean(gridError)" @click="accept">
						Apply on Packing Slip
					</Button>
				</div>
			</div>
		</template>
	</div>
</template>
