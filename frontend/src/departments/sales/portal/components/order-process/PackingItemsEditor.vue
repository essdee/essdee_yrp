<script setup>
import { computed, ref } from "vue"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import { itemsToGrid } from "@/components/detail/grid/grid"
import Icon from "@/components/ui/Icon.vue"
import { getTotalBoxes, itemKey, packingQuantityKeys } from "./process"

/** Fusion PackingSlipItemsEditor: ordered quantities with stock above, packed inputs below. */
const props = defineProps({
	items: { type: Array, default: () => [] },
	sizeTypes: { type: Object, default: () => ({}) },
	originalQuantities: { type: Object, default: () => ({}) },
	originalMultipliers: { type: Object, default: () => ({}) },
	stockProvider: { type: Function, default: null },
	stockLoading: Boolean,
	disableCarton: Boolean,
})
const emit = defineEmits(["remove", "quantity-change", "multiplier-change", "carton-change", "split-change", "reorder"])

const dragged = ref(null)
const grid = computed(() => itemsToGrid(props.items, props.sizeTypes, itemKey))
const ROW_SETS = [{ key: "ordered" }, { key: "packed" }]
const TRAILING = [
	{ key: "multiplier", label: "Multiplier", width: 96 },
	{ key: "carton", label: "Cartons", width: 96 },
	{ key: "split", label: "Split Evenly", width: 96 },
]
const STOCK_TONES = {
	avail: "packing-stock--available",
	warn: "packing-stock--warning",
	not_avail: "packing-stock--unavailable",
}

const original = (item) => props.originalQuantities[itemKey(item)] ?? item.qty ?? {}
const isAvailable = (item, key) => Boolean(key) && packingQuantityKeys(item, original(item)).includes(key)
const requestedTotal = (item) => getTotalBoxes({ qty: original(item) })
const stock = (item, key) => (props.stockProvider && isAvailable(item, key) ? props.stockProvider(item, key) : null)

function stockText(item, key) {
	if (props.stockLoading) return "…"
	const value = stock(item, key)?.value
	return value == null ? "—" : value
}

function drop(target) {
	const item = dragged.value
	dragged.value = null
	if (item && itemKey(item) !== itemKey(target)) emit("reorder", { item, target })
}

const box = "packing-requested block min-h-7 rounded-xs bg-surface-gray-2 px-1.5 py-1 text-left"
const input = "h-8 w-full min-w-0 rounded-sm border border-outline-gray-2 bg-surface-cards px-1 text-center text-sm tabular-nums focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none disabled:bg-surface-gray-1 disabled:text-ink-gray-5 [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none"
</script>

<template>
	<div class="grid min-w-0 gap-3" data-packing-items>
		<ItemSizeGrid
			v-if="items.length"
			:grid="grid"
			:header-types="Object.keys(sizeTypes)"
			:row-sets="ROW_SETS"
			:trailing-columns="TRAILING"
			:sortable="false"
			:widths="{ serial: 44, item: 170, slot: 80, quantity: 96 }"
			quantity-label="Total Boxes"
			draggable-rows
			@row-dragstart="(group) => (dragged = group.item)"
			@row-dragend="dragged = null"
			@row-drop="(group) => drop(group.item)"
		>
			<template #item="{ group: { item } }"><span class="font-semibold break-words" title="Drag to reorder this item">{{ item.item_name }}</span></template>
			<template #cell="{ group: { item }, set, label }">
				<template v-if="set.key === 'ordered'">
					<span
						v-if="stockProvider && isAvailable(item, label)"
						class="packing-stock mb-1 block min-h-4 rounded-xs border border-transparent px-1 text-left"
						:class="STOCK_TONES[stock(item, label)?.indicator] ?? 'text-ink-gray-5'"
						title="Available stock"
						data-stock
					>
						{{ stockText(item, label) }}
					</span>
					<span :class="box" class="font-medium">{{ isAvailable(item, label) ? original(item)[label] || "—" : "—" }}</span>
				</template>
				<input
					v-else-if="isAvailable(item, label)"
					type="number"
					min="0"
					step="1"
					:class="input"
					:value="item.qty?.[label] ?? 0"
					:aria-label="`${item.item_name} ${label} packed`"
					data-packed-qty
					@input="emit('quantity-change', { item, key: label, value: Number($event.target.value) || 0 })"
				/>
				<span v-else class="grid h-7 place-items-center rounded-sm bg-surface-gray-2 text-ink-gray-5" aria-label="Size not available for this item">—</span>
			</template>
			<template #total="{ group: { item }, set }">
				<span :class="box" class="font-semibold">{{ set.key === "ordered" ? requestedTotal(item) : getTotalBoxes(item) }}</span>
			</template>
			<template #trailing="{ group: { item }, column, set }">
				<template v-if="column.key === 'multiplier'">
					<span v-if="set.key === 'ordered'" :class="box">{{ originalMultipliers[itemKey(item)] ?? item.multiplier ?? 1 }}</span>
					<input
						v-else
						type="number"
						min="1"
						step="1"
						:class="input"
						:value="item.multiplier"
						:aria-label="`${item.item_name} multiplier`"
						data-packed-multiplier
						@input="emit('multiplier-change', { item, value: Number($event.target.value) || 1 })"
					/>
				</template>
				<template v-else-if="column.key === 'carton'">
					<button
						v-if="set.key === 'ordered'"
						type="button"
						class="rounded-sm p-1.5 text-ink-red-4 hover:bg-surface-red-1 focus-visible:ring-2 focus-visible:ring-outline-red-2 focus-visible:outline-none"
						title="Remove item"
						aria-label="Remove item"
						@click="emit('remove', item)"
					>
						<Icon name="trash" :size="16" />
					</button>
					<input
						v-else
						type="number"
						min="0"
						step="1"
						:class="input"
						:value="item.carton"
						:disabled="disableCarton"
						:aria-label="`${item.item_name} cartons`"
						@input="emit('carton-change', { item, value: Number($event.target.value) || 0 })"
					/>
				</template>
				<template v-else>
					<template v-if="set.key === 'ordered'">—</template>
					<input
						v-else
						type="checkbox"
						class="checkbox"
						:checked="item.split"
						:disabled="disableCarton"
						aria-label="Split cartons evenly"
						@change="emit('split-change', { item, value: $event.target.checked })"
					/>
				</template>
			</template>
		</ItemSizeGrid>
		<p v-else class="rounded-md border border-outline-gray-2 bg-surface-cards p-8 text-center text-sm text-ink-gray-5">
			No items selected.
		</p>
	</div>
</template>

<style scoped>
/* Fusion's packing table has its own spacing; other shared size grids stay compact. */
[data-packing-items] {
	--packing-success: #067647;
}
:global(.dark) [data-packing-items] {
	--packing-success: #47cd89;
}
[data-packing-items] :deep(thead),
[data-packing-items] :deep(th),
[data-packing-items] :deep(td) {
	position: static;
}
[data-packing-items] :deep(th) {
	padding: 8px 4px;
	font-size: 12px;
	text-align: center;
}
[data-packing-items] :deep([data-slot-header]) {
	vertical-align: top;
}
[data-packing-items] :deep([data-size-header] > span) {
	color: var(--ink-gray-9);
	font-size: 14px;
	font-weight: 400;
	line-height: 21px;
}
[data-packing-items] :deep(td) {
	padding: 6px 4px;
	color: var(--ink-gray-9);
}
[data-packing-items] :deep(td[rowspan]) {
	padding: 8px 6px;
}
[data-packing-items] :deep([data-row-set="packed"] td:has([data-packed-qty])) {
	padding: 4px;
}
.packing-stock {
	font-size: 14px;
	font-weight: 400;
	line-height: 21px;
}
.packing-stock--available {
	border-color: color-mix(in srgb, var(--packing-success) 28%, transparent);
	background: color-mix(in srgb, var(--packing-success) 10%, transparent);
	color: var(--packing-success);
}
.packing-stock--warning {
	border-color: color-mix(in srgb, #c46b08 30%, transparent);
	background: color-mix(in srgb, #f59e0b 12%, transparent);
	color: #a15c00;
}
.packing-stock--unavailable {
	border-color: color-mix(in srgb, var(--ink-red-4) 28%, transparent);
	background: color-mix(in srgb, var(--ink-red-4) 10%, transparent);
	color: var(--ink-red-4);
}
.packing-requested {
	background: color-mix(in srgb, var(--ink-gray-5) 15%, transparent);
	font-size: 14px;
	font-weight: 400;
	line-height: 21px;
}
</style>
