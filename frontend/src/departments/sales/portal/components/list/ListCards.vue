<script setup>
import { computed, useTemplateRef } from "vue"
import { useVirtualizer } from "@tanstack/vue-virtual"
import ListCell from "./ListCell.vue"
import { formatCell, getCardLayout, getLineText, isCustomerColumn } from "./format"

const props = defineProps({
	columns: { type: Array, required: true },
	rows: { type: Array, required: true },
	rowKey: { type: String, default: "name" },
	skeletonRows: { type: Number, default: 0 },
	card: { type: Object, default: null },
	/** Field cards; a number shows that many fields instead of the first four. */
	fields: { type: [Boolean, Number], default: false },
	clickable: { type: Boolean, default: true },
})

const emit = defineEmits(["open"])
const VIRTUAL_THRESHOLD = 100
const CARD_HEIGHT = 120
/** Fusion's margin between `fields` cards, which a measured card height leaves out. */
const FIELDS_CARD_GAP = 16

/** Long lists (Pending Orders loads every order) render only the cards in view of the list's scroll container. */
const cardList = useTemplateRef("cardList")
const isVirtual = computed(() => props.rows.length > VIRTUAL_THRESHOLD)
const virtualizer = useVirtualizer(
	computed(() => ({
		count: isVirtual.value ? props.rows.length : 0,
		getScrollElement: () => cardList.value?.parentElement,
		estimateSize: () => CARD_HEIGHT,
		gap: props.fields ? FIELDS_CARD_GAP : 0,
		overscan: 6,
	})),
)
const visibleRows = computed(() => {
	if (!isVirtual.value) return props.rows.map((row, index) => ({ row, index }))
	return virtualizer.value.getVirtualItems().map((item) => ({ row: props.rows[item.index], index: item.index })).filter((item) => item.row)
})
const padding = computed(() => {
	const items = isVirtual.value ? virtualizer.value.getVirtualItems() : []
	if (!items.length) return {}
	return { paddingTop: `${items[0].start}px`, paddingBottom: `${virtualizer.value.getTotalSize() - items.at(-1).end}px` }
})
const fieldColumns = computed(() => props.columns.filter((column) => column.fieldname !== "name" && column.type !== "index").slice(0, typeof props.fields === "number" ? props.fields : 4))
const layout = computed(() => getCardLayout(props.columns))

function getMeta(row) {
	return layout.value.meta
		.filter((column) => !isCustomerColumn(column))
		.map((column) => ({ key: column.fieldname, text: formatCell(column, row) }))
		.filter((item) => item.text)
}

function isCustomerLine(line) {
	return line.columns.length === 1 && isCustomerColumn(line.columns[0])
}

function onKeydown(event, row) {
	if (props.clickable && event.target === event.currentTarget) emit("open", row)
}

function onClick(row) {
	if (props.clickable) emit("open", row)
}
</script>

<template>
	<ul ref="cardList" class="flex flex-col" :style="padding">
		<li
			v-for="{ row, index } in visibleRows"
			:key="row[rowKey]"
			:ref="isVirtual ? virtualizer.measureElement : undefined"
			:data-index="index"
			:tabindex="clickable ? 0 : undefined"
			class="flex flex-col gap-1 border-b border-outline-gray-1 px-1 py-2.5 outline-none"
			:class="[clickable && 'cursor-pointer hover:bg-surface-gray-1 focus-visible:bg-surface-gray-2', fields && 'm-2 rounded-lg border p-3 shadow-sm']"
			data-list-card
			@click="onClick(row)"
			@keydown.enter="onKeydown($event, row)"
		>
			<template v-if="fields">
				<span class="text-sm font-semibold text-ink-gray-9">{{ row[rowKey] }}</span>
				<dl class="mt-2 grid grid-cols-2 gap-x-3 gap-y-2">
					<div v-for="column in fieldColumns" :key="column.fieldname" class="min-w-0">
						<dt class="text-[10px] font-semibold uppercase tracking-wide text-ink-gray-5">{{ column.label }}</dt>
						<dd class="mt-1 min-w-0 break-words text-sm text-ink-gray-8"><ListCell :column="column" :row="row" /></dd>
					</div>
				</dl>
			</template>
			<template v-else-if="card">
				<div class="flex min-w-0 items-start justify-between gap-2">
					<div class="flex min-w-0 flex-col">
						<span v-if="card.eyebrow" class="text-xs text-ink-gray-5 tabular-nums">{{ formatCell(card.eyebrow, row) }}</span>
						<span class="flex min-w-0 truncate text-base font-semibold text-ink-gray-9">
							<ListCell :column="card.title" :row="row" :show-secondary="false" />
						</span>
						<span v-if="card.subtitle" class="truncate text-xs text-ink-gray-5">{{ formatCell(card.subtitle, row) }}</span>
					</div>
					<ListCell v-if="card.status && row[card.status.fieldname]" :column="card.status" :row="row" class="shrink-0" />
				</div>
				<template v-for="(line, index) in card.lines" :key="index">
					<div v-if="isCustomerLine(line)" class="flex min-w-0 text-base font-medium text-ink-gray-8">
						<ListCell :column="line.columns[0]" :row="row" :show-secondary="false" />
					</div>
					<p v-else class="truncate text-sm text-ink-gray-6">{{ getLineText(line, row) }}</p>
				</template>
				<dl v-if="card.metrics.length" class="mt-1 grid grid-cols-3 gap-2 border-t border-outline-gray-1 pt-2" data-card-metrics>
					<div v-for="metric in card.metrics" :key="metric.fieldname" class="min-w-0">
						<dt class="truncate text-2xs text-ink-gray-5">{{ metric.label }}</dt>
						<dd class="truncate text-sm font-medium text-ink-gray-8 tabular-nums">{{ formatCell(metric.column, row) || "-" }}</dd>
					</div>
				</dl>
				<p v-if="card.footer" class="text-xs font-medium text-ink-gray-7 tabular-nums">
					{{ formatCell(card.footer.column, row) || 0 }} {{ card.footer.suffix }}
				</p>
			</template>
			<template v-else>
				<div class="flex min-w-0 items-center justify-between gap-2">
					<span class="min-w-0 truncate text-base font-medium text-ink-gray-9">
						<ListCell :column="layout.title" :row="row" :show-secondary="false" />
					</span>
					<ListCell v-if="layout.status" :column="layout.status" :row="row" class="shrink-0" />
				</div>
				<div v-for="column in layout.subtitle" :key="column.fieldname" class="flex min-w-0 text-sm text-ink-gray-7">
					<ListCell :column="column" :row="row" :show-secondary="false" />
				</div>
				<p v-if="getMeta(row).length" class="truncate text-xs text-ink-gray-5">
					<template v-for="(item, index) in getMeta(row)" :key="item.key">
						<span v-if="index" aria-hidden="true"> · </span>{{ item.text }}
					</template>
				</p>
			</template>
		</li>
		<li v-for="index in skeletonRows" :key="`skeleton-${index}`" class="flex flex-col gap-2 border-b border-outline-gray-1 px-1 py-3" aria-hidden="true">
			<div class="h-3.5 w-1/2 animate-pulse rounded-sm bg-surface-gray-2" />
			<div class="h-3 w-3/4 animate-pulse rounded-sm bg-surface-gray-2" />
		</li>
	</ul>
</template>
