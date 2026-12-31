<script setup>
import { computed, ref, watch } from "vue"
import { getRetailSummary } from "@/api/retail"
import Dialog from "@/components/ui/Dialog.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import FieldGrid from "../FieldGrid.vue"
import ItemSizeGrid from "../grid/ItemSizeGrid.vue"
import RetailOrderLinkDialog from "./RetailOrderLinkDialog.vue"
import { SUMMARY_ORDER_COLUMNS, SUMMARY_ORDER_TRAILING, SUMMARY_QUANTITY_SETS, getRetailSummaryFields } from "./fields"

/** Fusion Retail Order Summary: the summarized demand per size, then each attached order's lines; a line opens its order. */
const { name, isOpen } = useRouteDocument()
const { data, isLoading, error, load } = useDetailLoader(getRetailSummary, "Failed to load retail order summary")
const doc = computed(() => data.value?.doc)
const fields = computed(() => getRetailSummaryFields(doc.value, data.value.names))
const orderName = ref("")

watch(name, (value) => value && load(value), { immediate: true })
</script>

<template>
	<Dialog v-model:open="isOpen" :title="`Retail Order Summary ${name}`" size="document">
		<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
			<div class="h-[120px] rounded-lg bg-surface-gray-2" />
			<div class="h-[240px] rounded-lg bg-surface-gray-2" />
		</div>
		<p v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">{{ error }}</p>
		<div v-else-if="doc" class="flex flex-col gap-4">
			<FieldGrid :fields="fields" :columns="3" />
			<section data-summary-quantities>
				<h3 class="mb-2 text-base font-semibold text-ink-gray-9">Summarized Quantities</h3>
				<ItemSizeGrid :grid="data.grid" :quantity-sets="SUMMARY_QUANTITY_SETS" compact />
			</section>
			<section data-summary-orders>
				<h3 class="mb-2 flex items-baseline gap-2 text-base font-semibold text-ink-gray-9">
					Retail Orders <span class="text-xs font-normal text-ink-gray-5">{{ data.orders.length }} attached</span>
				</h3>
				<ItemSizeGrid
					v-if="data.orders_grid.groups.length"
					:grid="data.orders_grid"
					:extra-columns="SUMMARY_ORDER_COLUMNS"
					:trailing-columns="SUMMARY_ORDER_TRAILING"
					quantity-label="Order Qty"
					:sortable="false"
					clickable
					compact
					@row-click="orderName = $event.retail_order"
				>
					<template #extra="{ group, column }">
						<span class="block break-words leading-tight" :class="column.key === 'retail_order' && 'font-medium text-ink-blue-3'">{{ group[column.key] || "-" }}</span>
					</template>
				</ItemSizeGrid>
				<p v-else class="rounded-md border border-dashed border-outline-gray-2 px-4 py-8 text-center text-sm text-ink-gray-5">No retail orders attached</p>
			</section>
			<RetailOrderLinkDialog v-model:name="orderName" />
		</div>
	</Dialog>
</template>
