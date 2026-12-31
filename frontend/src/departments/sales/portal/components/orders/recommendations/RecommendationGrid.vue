<script setup>
import { computed } from "vue"
import { formatNumber } from "@/components/list/format"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import { itemsToGrid } from "@/components/detail/grid/grid"

/** Fusion OrderStockGrid, read only: per item an Order row (recommended boxes) and a Stock row (free boxes
 * now, or only the status colour without YRP Bin read). */
const props = defineProps({
	items: { type: Array, default: () => [] },
	sizeTypes: { type: Object, default: () => ({}) },
})

const grid = computed(() => itemsToGrid(props.items, props.sizeTypes))
const ROW_SETS = [{ key: "qty", label: "Order" }, { key: "stock", label: "Stock" }]
const STOCK_TONES = {
	avail: "bg-surface-green-1 text-ink-green-3",
	warn: "bg-surface-amber-1 text-ink-amber-3",
	not_avail: "bg-surface-red-1 text-ink-red-4",
}
const STATUS = { avail: "Available", warn: "Limited", not_avail: "Unavailable" }

function stockAttrs(group, set, label) {
	if (set.key !== "stock") return null
	const stock = group.stock?.[label]
	return { class: STOCK_TONES[stock?.indicator] ?? "", title: stock ? `Stock: ${STATUS[stock.indicator] ?? "Not available"}` : "Stock: Not available" }
}
/** Stock numbers come only to YRP Bin readers; others see the status colours alone. */
const hasStockNumbers = (group) => Object.values(group.stock ?? {}).some((entry) => entry.value != null)
const total = (values) => values.reduce((sum, value) => sum + (Number(value) || 0), 0)
</script>

<template>
	<ItemSizeGrid
		:grid="grid"
		:header-types="Object.keys(sizeTypes)"
		:row-sets="ROW_SETS"
		:cell-attrs="stockAttrs"
		:sortable="false"
		:widths="{ item: 140, slot: 52, rowSet: 56, quantity: 80 }"
		quantity-label="Total Boxes"
		data-recommendation-grid
	>
		<template #cell="{ group, set, label, value }">
			<template v-if="set.key === 'qty'">{{ value != null ? formatNumber(value) : "-" }}</template>
			<template v-else>{{ group.stock?.[label]?.value != null ? formatNumber(group.stock[label].value) : "-" }}</template>
		</template>
		<template #total="{ group, set }">
			<template v-if="set.key === 'qty'">{{ formatNumber(total(Object.values(group.qty))) }}</template>
			<template v-else>{{ hasStockNumbers(group) ? formatNumber(total(Object.values(group.stock).map((entry) => entry.value))) : "-" }}</template>
		</template>
	</ItemSizeGrid>
</template>
