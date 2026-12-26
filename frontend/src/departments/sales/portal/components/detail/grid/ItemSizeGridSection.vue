<script setup>
import { computed } from "vue"
import { formatQuantity as formatNumber } from "@/components/list/format"
import ItemSizeGrid from "./ItemSizeGrid.vue"
import { getGrandTotal, getGridRows, splitByUom } from "./grid"

const props = defineProps({
	title: { type: String, default: "" },
	grid: { type: Object, required: true },
	set: { type: String, default: "original" },
	headerTypes: { type: Array, default: null },
	showTotal: Boolean,
	columnTotals: Boolean,
	totalKey: { type: String, default: "" },
	collapsible: Boolean,
	/** A collapsible section that starts open. */
	open: Boolean,
	extraColumns: { type: Array, default: () => [] },
	/** `boxesOnly` columns are left out of a Pieces section, as Fusion hides Mult. and Total Boxes there. */
	trailingColumns: { type: Array, default: () => [] },
	clickable: Boolean,
	compact: Boolean,
	showZero: Boolean,
	selectedKeys: { type: Array, default: () => [] },
	/** Heading of the per-line total column before the section's UOM, e.g. "Total " gives "Total Boxes". */
	quantityPrefix: { type: String, default: "Total " },
	sortable: { type: Boolean, default: true },
})

defineEmits(["row-click"])

const tones = { Box: "bg-surface-blue-1", Piece: "bg-surface-orange-1" }

const sections = computed(() =>
	splitByUom(props.grid.groups)
		.map((section) => {
			const rows = getGridRows(section.groups, props.set)
			return { ...section, count: rows.length, total: props.totalKey ? rows.reduce((sum, row) => sum + Number(row.group[props.totalKey] || 0), 0) : getGrandTotal(rows) }
		})
		.filter((section) => section.count),
)
const isSplit = computed(() => sections.value.length > 1)
</script>

<template>
	<component
		:is="collapsible ? 'details' : 'section'"
		:open="(collapsible && open) || undefined"
		:class="collapsible && 'group rounded-md border border-outline-gray-2 p-3'"
		:data-grid-section="set"
	>
		<component
			:is="collapsible ? 'summary' : 'h3'"
			v-if="title"
			class="text-base font-semibold text-ink-gray-9"
			:class="collapsible ? 'cursor-pointer rounded-xs focus-visible:ring-2 focus-visible:ring-outline-gray-3 focus-visible:outline-none' : 'mb-2'"
		>
			{{ title }}
		</component>
		<div :class="collapsible && 'mt-3'">
			<p v-if="!sections.length" class="rounded-md border border-dashed border-outline-gray-2 px-4 py-8 text-center text-sm text-ink-gray-5">
				No items
			</p>
			<div v-for="section in sections" :key="section.uom" :class="isSplit && ['mb-3 rounded-md p-2 last:mb-0', tones[section.uom] ?? 'bg-surface-gray-1']">
				<p v-if="isSplit" class="mb-2 flex items-baseline gap-2 text-sm font-semibold text-ink-gray-8">
					{{ section.label }}
					<span class="text-xs font-normal text-ink-gray-5">{{ section.count }} item{{ section.count === 1 ? "" : "s" }}</span>
				</p>
				<ItemSizeGrid
					:grid="{ size_types: grid.size_types, groups: section.groups }"
					:set="set"
					:header-types="headerTypes"
					:quantity-label="`${quantityPrefix}${section.label}`"
					:show-total="showTotal"
					:column-totals="columnTotals"
					:extra-columns="extraColumns"
					:trailing-columns="section.uom === 'Piece' ? trailingColumns.filter((column) => !column.boxesOnly) : trailingColumns"
					:clickable="clickable"
					:compact="compact"
					:show-zero="showZero"
					:sortable="sortable"
					:selected-keys="selectedKeys"
					@row-click="$emit('row-click', $event)"
				>
					<template v-if="$slots.extra" #extra="scope"><slot name="extra" v-bind="scope" /></template>
					<template v-if="$slots.trailing" #trailing="scope"><slot name="trailing" v-bind="scope" /></template>
				</ItemSizeGrid>
				<div
					v-if="!$slots.totals"
					class="mt-2 flex justify-end rounded-md border border-outline-gray-1 bg-surface-gray-1 px-3 py-2 text-sm"
					data-grand-total
				>
					<slot name="section-totals" :section="section"><span class="font-semibold text-ink-gray-9 tabular-nums">Total {{ section.label }}: {{ formatNumber(section.total) }}</span></slot>
				</div>
			</div>
			<slot v-if="sections.length" name="totals" />
		</div>
	</component>
</template>
