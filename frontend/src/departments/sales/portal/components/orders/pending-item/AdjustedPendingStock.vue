<script setup>
import { computed } from "vue"
import { formatNumber } from "@/components/list/format"
import { getAvailableStock } from "./pending-item"

/** Fusion AdjustedPendingStock: the item's free stock less the selected lines, per size. */
const props = defineProps({
	itemName: { type: String, required: true },
	sizeColumns: { type: Array, required: true },
	stockRow: { type: Object, required: true },
	selectedRows: { type: Array, required: true },
})

const available = computed(() => getAvailableStock(props.sizeColumns, props.stockRow, props.selectedRows))
const minWidth = computed(() => `${Math.max(280, 180 + props.sizeColumns.length * 68)}px`)
</script>

<template>
	<section v-if="sizeColumns.length" class="shrink-0 overflow-x-auto rounded-md border border-outline-blue-1 bg-surface-blue-1" data-adjusted-stock>
		<div class="flex items-center justify-between gap-3 border-b border-outline-blue-1 px-3 py-2">
			<h3 class="text-sm font-semibold text-ink-gray-8">Available Stock After Selection</h3>
			<span class="text-xs text-ink-gray-5">{{ selectedRows.length }} {{ selectedRows.length === 1 ? "row" : "rows" }} selected</span>
		</div>
		<table class="w-full table-fixed border-collapse text-[13px]" :style="{ minWidth }">
			<thead>
				<tr class="bg-surface-blue-2 text-xs font-semibold text-ink-gray-6">
					<th class="w-[180px] px-2 py-1.5 text-left">Item</th>
					<th v-for="column in sizeColumns" :key="column.fieldname" class="border-l border-outline-blue-1 px-2 py-1.5 text-center">
						<span v-if="column.lines?.length" class="flex flex-col leading-tight">
							<span v-for="(line, index) in column.lines" :key="index" class="min-h-[1em]">{{ line }}</span>
						</span>
						<span v-else>{{ column.label }}</span>
					</th>
				</tr>
			</thead>
			<tbody>
				<tr class="bg-surface-cards text-ink-gray-8">
					<td class="truncate px-2 py-1.5" :title="itemName">{{ itemName }}</td>
					<td
						v-for="column in sizeColumns"
						:key="column.fieldname"
						class="border-l border-outline-blue-1 px-2 py-1.5 text-center font-semibold tabular-nums"
						:class="available[column.fieldname] < 0 && 'text-ink-red-4'"
						:data-stock-key="column.fieldname"
					>
						{{ formatNumber(available[column.fieldname]) }}
					</td>
				</tr>
			</tbody>
		</table>
	</section>
</template>
