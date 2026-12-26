<script setup>
import { computed, ref, useTemplateRef } from "vue"
import { useRouter } from "vue-router"
import { createItemCloseRequest, setItemPicklist } from "@/api/orders"
import { checkRecommendationFreshness } from "@/api/recommendations"
import RunReportView from "@/components/report/RunReportView.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import { can } from "@/permissions"
import { useBootStore } from "@/stores/boot"
import { useRecommendationsStore } from "@/stores/recommendations"
import { useToastStore } from "@/stores/toast"
import OrderCloseRequestDialog from "../OrderCloseRequestDialog.vue"
import RecommendationQueue from "../recommendations/RecommendationQueue.vue"
import AdjustedPendingStock from "./AdjustedPendingStock.vue"
import { getCloseLines, getLineKey, getPicklistLines, getSizeColumns, getStockRow, getTotalBoxes } from "./pending-item"

/** Fusion PendingItemDetailDialog: one item's pending order lines, picklist selection, Make Picklist,
 * Close Selected Orders, the stock left after the selection (from the parent's Stock row)
 * and, for staff, the recommendation queue of these customers. Without a line action the lines are read-only. */
const props = defineProps({
	config: { type: Object, required: true },
	title: { type: String, required: true },
	filters: { type: Object, required: true },
	context: { type: Array, default: () => [] },
})
const emit = defineEmits(["changed"])
const open = defineModel("open", { type: Boolean, default: false })

const toast = useToastStore()
const view = useTemplateRef("view")
const rows = ref([])
const columns = ref([])
const selected = ref([])
const isSaving = ref(false)
const isCloseOpen = ref(false)
const canPicklist = can("components.orderActions.picklist")
const canClose = can("components.orderActions.closeLines")
const canSeeStock = can("components.orderActions.viewAdjustedStock")
const reportConfig = canPicklist || canClose ? props.config : { ...props.config, selection: undefined }
const router = useRouter()
const recommendations = useRecommendationsStore()
const canManageRecommendations = can("components.orderTabs.managePendingRecommendations")
const canSeeQueue = useBootStore().isInternal && canManageRecommendations
const canApplyRecommendation = canManageRecommendations && can("pages.orderProcess")
const isQueueOpen = ref(false)
/** The parent's warehouses scope only the recommendations; the detail report takes no warehouse. */
const warehouses = computed(() => props.filters.warehouse ?? [])
const reportFilters = computed(() => {
	const { warehouse: _warehouse, ...rest } = props.filters
	return rest
})
const customers = computed(() => [...new Set(rows.value.map((row) => row.customer).filter(Boolean))])
const selectedRows = computed(() => {
	const keys = new Set(selected.value)
	return rows.value.filter((row) => keys.has(getLineKey(row)))
})
const stockRow = computed(() => getStockRow(props.context))
const sizeColumns = computed(() => getSizeColumns(columns.value))
const itemName = computed(() => props.context[0]?.item_name || props.filters.item)

function onLoaded(loaded) {
	rows.value = loaded.rows
	columns.value = loaded.columns
}

async function afterChange() {
	await view.value?.rerun()
	emit("changed")
}

async function makePicklist() {
	isSaving.value = true
	try {
		await setItemPicklist(getPicklistLines(rows.value, selected.value))
		toast.success("Picklist updated")
		await afterChange()
	} catch (error) {
		toast.error("Picklist failed", error?.message || "Unable to update the picklist")
	} finally {
		isSaving.value = false
	}
}

/** Fusion acceptRecommendation: warn when stock moved (the check fails open), then open Order Process. */
async function acceptRecommendation(customer) {
	if (!canApplyRecommendation) return
	try {
		const freshness = await checkRecommendationFreshness(customer, warehouses.value)
		if (freshness?.fresh === false) toast.warn("Stock changed", freshness.notice || "Recommendations are being refreshed.")
	} catch {
		// Fail open, as Fusion does.
	}
	recommendations.accept(customer, null, [...warehouses.value])
	router.push({ name: "order-process" })
}

function sendClose(reason, comments) {
	return createItemCloseRequest(getCloseLines(selectedRows.value), reason, comments)
}
</script>

<template>
	<Dialog v-model:open="open" :title="title" size="full">
		<div class="flex h-full min-h-0 flex-col gap-3">
			<div v-if="canSeeQueue" class="flex justify-end">
				<Button variant="outline" @click="isQueueOpen = !isQueueOpen">{{ isQueueOpen ? "Hide Recommendations" : "Show Recommendations" }}</Button>
			</div>
			<RecommendationQueue
				v-if="canSeeQueue && isQueueOpen && customers.length"
				:customers="customers"
				:sales-partner="filters.sales_partner || ''"
				:order-type="filters.order_type || ''"
				:warehouses="warehouses"
				:can-manage="canManageRecommendations"
				:can-apply="canApplyRecommendation"
				@accept="acceptRecommendation"
			/>
			<AdjustedPendingStock v-if="canSeeStock && stockRow" :item-name="itemName" :size-columns="sizeColumns" :stock-row="stockRow" :selected-rows="selectedRows" />
			<RunReportView ref="view" v-model:selected="selected" class="min-h-[50dvh]" :config="reportConfig" :base-filters="reportFilters" @loaded="onLoaded" />
		</div>
		<template #footer>
			<div class="flex w-full flex-wrap justify-between gap-2">
				<Button v-if="canClose" variant="danger-outline" :disabled="!selectedRows.length" @click="isCloseOpen = true">Close Selected Orders</Button>
				<span v-else />
				<div class="flex gap-2">
					<Button v-if="filters.customer && canApplyRecommendation" variant="outline" @click="acceptRecommendation(filters.customer)">Accept &amp; Create Packing Slip</Button>
					<Button v-if="canPicklist" variant="solid" :loading="isSaving" :disabled="!rows.length" @click="makePicklist">Make Picklist</Button>
					<Button variant="outline" @click="open = false">Close</Button>
				</div>
			</div>
		</template>
	</Dialog>
	<OrderCloseRequestDialog
		v-model:open="isCloseOpen"
		:line-count="selectedRows.length"
		:total-boxes="getTotalBoxes(selectedRows)"
		:send="sendClose"
		@closed="afterChange"
	/>
</template>
