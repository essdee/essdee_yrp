<script setup>
import { getCell } from "./commission-statement"

/** A read-only statement table: an optional group heading, the group's rows, then its total as the last row. A column with
 * `href(row)` links its cell to that address in a new tab. */
defineProps({
	columns: { type: Array, required: true },
	/** `[{ key, name, total, rows }]`; a group without a name shows no heading or total row. */
	groups: { type: Array, required: true },
	emptyText: { type: String, required: true },
})

const align = (column) => (column.align === "right" ? "text-right tabular-nums" : "text-left")
</script>

<template>
	<p v-if="!groups.some((group) => group.rows.length)" class="py-10 text-center text-sm text-ink-gray-5">{{ emptyText }}</p>
	<div v-else class="overflow-x-auto rounded-lg border border-outline-gray-2">
		<table class="w-full border-separate border-spacing-0 text-sm">
			<thead>
				<tr>
					<th v-for="column in columns" :key="column.label" scope="col" class="h-8 border-b border-outline-gray-2 bg-surface-gray-2 px-3 font-normal whitespace-nowrap text-ink-gray-5" :class="align(column)">
						{{ column.label }}
					</th>
					<th v-if="$slots.action" scope="col" class="h-8 w-px border-b border-outline-gray-2 bg-surface-gray-2 px-3"><span class="sr-only">Actions</span></th>
				</tr>
			</thead>
			<tbody v-for="group in groups" :key="group.key">
				<tr v-if="group.name" data-group-row>
					<th scope="colgroup" :colspan="columns.length" class="border-b border-outline-gray-1 bg-surface-gray-1 px-3 py-1.5 text-left font-semibold text-ink-gray-8">{{ group.name }}</th>
				</tr>
				<tr v-for="(row, index) in group.rows" :key="index">
					<td v-for="column in columns" :key="column.label" class="border-b border-outline-gray-1 px-3 py-1.5 whitespace-nowrap text-ink-gray-8" :class="align(column)">
						<a v-if="column.href?.(row)" :href="column.href(row)" target="_blank" rel="noopener" class="text-ink-blue-link hover:underline">{{ getCell(column, row) }}</a>
						<template v-else>{{ getCell(column, row) }}</template>
					</td>
					<td v-if="$slots.action" class="border-b border-outline-gray-1 px-3 py-0.5 text-right"><slot name="action" :row="row" /></td>
				</tr>
				<tr v-if="group.name" data-group-total>
					<th scope="row" :colspan="columns.length - 1" class="border-b border-outline-gray-1 px-3 py-1.5 text-right font-semibold text-ink-gray-8">Total Commission of {{ group.name }}</th>
					<td class="border-b border-outline-gray-1 px-3 py-1.5 text-right font-semibold text-ink-gray-8 tabular-nums">{{ group.total }}</td>
				</tr>
			</tbody>
		</table>
	</div>
</template>
