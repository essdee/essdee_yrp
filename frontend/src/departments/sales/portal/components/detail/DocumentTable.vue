<script setup>
import ListCell from "@/components/list/ListCell.vue"
import { getAlign } from "@/components/list/format"

/** A small read-only table of linked documents; a row opens its document. */
defineProps({
	title: { type: String, required: true },
	columns: { type: Array, required: true },
	rows: { type: Array, required: true },
	emptyText: { type: String, required: true },
})

const emit = defineEmits(["open"])
const alignClass = { left: "text-left", right: "text-right", center: "text-center" }

function onKeydown(event, row) {
	if (event.target === event.currentTarget) emit("open", row)
}
</script>

<template>
	<section class="rounded-lg border border-outline-gray-2 bg-surface-white p-4" :data-document-table="title">
		<h3 class="mb-3 text-base font-semibold text-ink-gray-9">{{ title }}</h3>
		<p v-if="!rows.length" class="text-sm text-ink-gray-5">{{ emptyText }}</p>
		<div v-else class="overflow-x-auto">
			<table class="w-full min-w-[36rem] border-separate border-spacing-0 text-sm">
				<thead>
					<tr>
						<th
							v-for="column in columns"
							:key="column.fieldname"
							scope="col"
							class="h-8 border-b border-outline-gray-2 bg-surface-gray-2 px-3 font-normal whitespace-nowrap text-ink-gray-5 first:rounded-l-sm last:rounded-r-sm"
							:class="alignClass[getAlign(column)]"
						>
							{{ column.label }}
						</th>
					</tr>
				</thead>
				<tbody>
					<tr
						v-for="row in rows"
						:key="row.name"
						tabindex="0"
						class="group h-row cursor-pointer outline-none"
						data-document-row
						@click="emit('open', row)"
						@keydown.enter="onKeydown($event, row)"
					>
						<td
							v-for="column in columns"
							:key="column.fieldname"
							class="border-b border-outline-gray-1 px-3 whitespace-nowrap text-ink-gray-7 group-hover:bg-surface-gray-1 group-focus-visible:bg-surface-gray-2"
							:class="[alignClass[getAlign(column)], column.fieldname === 'name' && 'font-medium text-ink-gray-9', getAlign(column) === 'right' && 'tabular-nums']"
						>
							<ListCell :column="column" :row="row" />
						</td>
					</tr>
				</tbody>
			</table>
		</div>
	</section>
</template>
