<script setup>
import { computed, useSlots } from "vue"
import { formatDate, formatNumber } from "@/components/list/format"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import { itemsToGrid } from "@/components/detail/grid/grid"
import { getTotalBoxes, itemKey } from "./process"

/** Fusion OrderProcessItemsTable: one table per size section with order context and an Action slot.
 * `selectable` rows toggle `selectedKeys` on click, Enter or Space, and each section has Select all / Clear. */
const props = defineProps({
	items: { type: Array, default: () => [] },
	sizeTypes: { type: Object, default: () => ({}) },
	showOrderContext: Boolean,
	showLastDispatch: Boolean,
	selectable: Boolean,
	rowSelected: { type: Function, default: () => false },
})
const slots = useSlots()
const selectedKeys = defineModel("selectedKeys", { type: Array, default: () => [] })

const grid = computed(() => itemsToGrid(props.items, props.sizeTypes, itemKey))
const selected = computed(() => new Set(selectedKeys.value))
const ORDER_CONTEXT = [
	{ key: "order_date", label: "Order Date", width: 80 },
	{ key: "order", label: "Order", width: 80 },
	{ key: "order_sheet_no", label: "Sheet No", width: 70 },
]
const trailing = computed(() => [
	{ key: "multiplier", label: "Multiplier", width: 60 },
	...(props.showLastDispatch ? [{ key: "last_dispatch", label: "Last Dispatch", width: 110 }] : []),
	...(slots.action ? [{ key: "action", label: "Action", width: 100, sticky: "right" }] : []),
])

function isSelected(item) {
	return selected.value.has(itemKey(item))
}

function isSectionSelected(items) {
	return items.length > 0 && items.every(isSelected)
}

function toggle(items, checked) {
	const next = new Set(selectedKeys.value)
	for (const item of items) checked ? next.add(itemKey(item)) : next.delete(itemKey(item))
	selectedKeys.value = [...next]
}

function onRowClick(item, event) {
	const interactive = event?.target?.closest?.('a, button, input, select, textarea, [role="checkbox"]')
	if (props.selectable && !interactive) toggle([item], !isSelected(item))
}

function rowTone(group) {
	if (props.selectable && isSelected(group.item)) return "bg-surface-blue-2"
	return props.rowSelected(group.item) || props.showOrderContext ? "bg-surface-blue-1" : "bg-surface-cards"
}
</script>

<template>
	<div class="grid gap-3" data-process-items>
		<ItemSizeGrid
			v-if="items.length"
			:grid="grid"
			:header-types="Object.keys(sizeTypes)"
			:serial="false"
			:leading-columns="showOrderContext ? ORDER_CONTEXT : []"
			:trailing-columns="trailing"
			:row-class="rowTone"
			:clickable="selectable"
			:selected-keys="selectable ? selectedKeys : []"
			:sortable="false"
			:widths="{ item: 140, slot: 50, quantity: 64 }"
			quantity-label="Total Boxes"
			@row-click="(group, event) => onRowClick(group.item, event)"
		>
			<template #item-header="{ table }">
				<span class="flex items-center justify-center gap-1.5">
					Item Name
					<button
						v-if="selectable && table.rows.length"
						type="button"
						class="rounded-xs px-1 py-0.5 text-[10px] font-semibold text-accent hover:bg-surface-blue-1"
						:aria-label="isSectionSelected(table.rows.map((row) => row.group.item)) ? 'Clear all rows in this section' : 'Select all rows in this section'"
						@click="toggle(table.rows.map((row) => row.group.item), !isSectionSelected(table.rows.map((row) => row.group.item)))"
					>
						{{ isSectionSelected(table.rows.map((row) => row.group.item)) ? "Clear" : "Select all" }}
					</button>
				</span>
			</template>
			<template #leading="{ group: { item }, column }">
				<span v-if="column.key === 'order_date'" class="whitespace-nowrap">{{ formatDate(item.order_date) }}</span>
				<span v-else-if="column.key === 'order'" class="block break-words">
					<span class="font-semibold">{{ item.order }}</span>
					<span v-if="item.combo" class="block text-xs text-accent">Combo: {{ item.combo }}</span>
				</span>
				<span v-else class="block text-center tabular-nums">{{ item.order_sheet_no || "—" }}</span>
			</template>
			<template #item="{ group: { item } }">
				<span class="block leading-5 break-words text-ink-gray-9">{{ item.item_name }}</span>
				<span v-if="item.item_comments" class="mt-1.5 grid gap-0.5 rounded-xs border-l-[3px] border-outline-gray-3 bg-surface-gray-1 px-2 py-1.5 text-ink-gray-5">
					<span class="text-[10px] leading-none font-bold tracking-wider uppercase">Comment</span>
					<span class="text-xs leading-4 whitespace-pre-wrap">{{ item.item_comments }}</span>
				</span>
			</template>
			<template #cell="{ value }">{{ Number(value) ? formatNumber(Number(value)) : "—" }}</template>
			<template #total="{ group: { item } }"><span class="font-semibold">{{ formatNumber(getTotalBoxes(item)) }}</span></template>
			<template #trailing="{ group: { item }, column }">
				<template v-if="column.key === 'multiplier'">{{ item.multiplier || 1 }}</template>
				<span v-else-if="column.key === 'last_dispatch'" class="break-words">{{ item.last_dispatch || "—" }}</span>
				<slot v-else name="action" :item="item" />
			</template>
		</ItemSizeGrid>
		<p v-else class="rounded-md border border-outline-gray-2 bg-surface-cards p-8 text-center text-sm text-ink-gray-5">
			No order items found.
		</p>
	</div>
</template>
