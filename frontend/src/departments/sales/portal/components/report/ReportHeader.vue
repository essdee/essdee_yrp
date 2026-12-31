<script setup>
import { computed, onBeforeUnmount, ref } from "vue"
import { tableFeatures, useTable } from "@tanstack/vue-table"
import { getAlign } from "@/components/list/format"
import Icon from "@/components/ui/Icon.vue"
import { getColumnDefs, getHeaderCells } from "./header"
import { HEADER_TONES } from "./view"

/** Grouped header (TanStack header groups, no rows), stacked size labels, sort buttons and the column filter row. */
const props = defineProps({
	columns: { type: Array, required: true },
	header: { type: Array, default: () => [] },
	gridTemplate: { type: String, required: true },
	sort: { type: Object, default: null },
	filters: { type: Object, required: true },
	canQuery: Boolean,
	showFilters: Boolean,
	/** `report` is Fusion's FReportGrid: title-case grey header with column rules; `list` its uppercase data table. */
	variant: { type: String, default: "list" },
	/** A leading checkbox or group toggle column: a sticky header cell before the columns. */
	leading: Boolean,
	/** A trailing row-action column: its header label (blank when none). */
	trailing: { type: String, default: "" },
	/** Pinned columns' sticky left offsets by fieldname. */
	frozenLeft: { type: Object, default: () => ({}) },
	/** Top-level header cells drag to reorder; a group moves with its columns (`column-order.js` unit ids). */
	reorderable: Boolean,
	/** Collapsible groups: the leading header cell expands or collapses every group. */
	groupToggle: { type: Object, default: null },
	/** Row selection: the leading header checkbox (`state` "none", "some" or "all") selects or clears every row. */
	selectAll: { type: Object, default: null },
})
const emit = defineEmits(["sort", "filter", "resize", "reset-width", "pin", "reorder", "expand-all", "select-all"])
const HEADER_VARIANTS = {
	list: "min-h-9 px-3 tracking-[0.055em] uppercase",
	report: "min-h-[34px] px-2.5 tracking-[0.015em] border-b-outline-gray-3",
}
const FILTER_DELAY_MS = 300

const table = useTable({
	features: tableFeatures({}),
	columns: computed(() => getColumnDefs(props.columns, props.header)),
	data: [],
})
const leafIds = computed(() => props.columns.map((column) => column.fieldname))
const cells = computed(() => getHeaderCells(table.getHeaderGroups(), leafIds.value))
const headerRows = computed(() => table.getHeaderGroups().length)
const offset = computed(() => (props.leading ? 1 : 0))
const alignClass = { left: "justify-start text-left", right: "justify-end text-right", center: "justify-center text-center" }

/** A top-level cell's unit: its column, or `group:<first column>` for a header group. */
const getUnitId = (cell) => (cell.isLeaf ? cell.columnId : `group:${leafIds.value[cell.column - 1]}`)
const isDraggable = (cell) => props.reorderable && cell.row === 1
const dragging = ref("")
const dropTarget = ref("")

function onDragStart(event, cell) {
	dragging.value = getUnitId(cell)
	event.dataTransfer.effectAllowed = "move"
	event.dataTransfer.setData("text/plain", dragging.value)
}

function onDragOver(event, cell) {
	if (!dragging.value || !isDraggable(cell)) return
	event.preventDefault()
	dropTarget.value = getUnitId(cell)
}

function onDrop(cell) {
	if (dragging.value && dragging.value !== getUnitId(cell)) emit("reorder", dragging.value, getUnitId(cell))
	onDragEnd()
}

function onDragEnd() {
	dragging.value = dropTarget.value = ""
}

const timers = new Map()
function onFilterInput(fieldname, value) {
	clearTimeout(timers.get(fieldname))
	timers.set(fieldname, setTimeout(() => emit("filter", fieldname, value), FILTER_DELAY_MS))
}
onBeforeUnmount(() => timers.forEach(clearTimeout))

function sortIcon(fieldname) {
	if (props.sort?.fieldname !== fieldname) return ""
	return props.sort.order === "asc" ? "arrowUp" : "arrowDown"
}

const isFrozen = (fieldname) => fieldname in props.frozenLeft
const getFrozenStyle = (fieldname) => (isFrozen(fieldname) ? { left: `${props.frozenLeft[fieldname]}px` } : {})

function ariaSort(fieldname) {
	if (props.sort?.fieldname !== fieldname) return "none"
	return props.sort.order === "asc" ? "ascending" : "descending"
}
</script>

<template>
	<div role="rowgroup" class="grid bg-surface-cards" :style="{ gridTemplateColumns: gridTemplate }" data-report-header>
		<div
			v-if="leading"
			class="sticky left-0 z-[2] flex flex-col items-center justify-center gap-1 border-r border-b border-outline-gray-1"
			:class="variant === 'report' ? 'bg-surface-gray-1' : 'bg-surface-cards'"
			:style="{ gridColumn: 1, gridRow: `1 / span ${headerRows + 1}` }"
		>
			<input
				v-if="selectAll"
				type="checkbox"
				class="size-3.5 cursor-pointer accent-[var(--ink-gray-9,#171717)]"
				:checked="selectAll.state === 'all'"
				:indeterminate="selectAll.state === 'some'"
				:aria-label="selectAll.state === 'all' ? 'Clear selection' : 'Select all rows'"
				:title="selectAll.state === 'all' ? 'Clear selection' : 'Select all'"
				data-select-all
				@change="emit('select-all', selectAll.state !== 'all')"
			/>
			<button
				v-if="groupToggle"
				type="button"
				class="grid place-items-center rounded-sm text-ink-gray-5 hover:text-ink-gray-8 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
				:class="selectAll ? 'size-6' : 'size-full'"
				:aria-label="groupToggle.isExpanded ? 'Collapse all groups' : 'Expand all groups'"
				:title="groupToggle.isExpanded ? 'Collapse all' : 'Expand all'"
				data-expand-all
				@click="emit('expand-all', !groupToggle.isExpanded)"
			>
				<Icon :name="groupToggle.isExpanded ? 'chevronsUp' : 'chevronsDown'" :size="14" />
			</button>
		</div>
		<div
			v-for="(cell, index) in cells"
			:key="cell.id"
			role="columnheader"
			:aria-sort="cell.isLeaf ? ariaSort(cell.columnId) : undefined"
			:aria-colspan="cell.colSpan > 1 ? cell.colSpan : undefined"
			class="group/header flex min-w-0 items-center gap-0.5 border-r border-b border-outline-gray-1 py-1 text-[11px] font-semibold text-ink-gray-5 last:border-r-0"
			:class="[
				HEADER_VARIANTS[variant],
				cell.isLeaf ? alignClass[getAlign(cell.meta)] : 'justify-center text-center',
				cell.isLeaf && isFrozen(cell.columnId) ? 'sticky z-[2]' : 'relative',
				(cell.isLeaf && HEADER_TONES[cell.meta.tone]) || (variant === 'report' ? 'bg-surface-gray-1' : 'bg-surface-cards'),
				isDraggable(cell) && 'cursor-grab',
				isDraggable(cell) && dragging === getUnitId(cell) && 'opacity-50',
				isDraggable(cell) && dropTarget === getUnitId(cell) && dragging !== dropTarget && 'shadow-[inset_0_-2px_0_var(--accent)]',
			]"
			:style="{ gridColumn: `${cell.column + offset} / span ${cell.colSpan}`, gridRow: `${cell.row} / span ${cell.rowSpan}`, ...(cell.isLeaf ? getFrozenStyle(cell.columnId) : {}) }"
			:data-header-cell="cell.columnId"
			:data-header-index="index"
			:draggable="isDraggable(cell) ? 'true' : undefined"
			:data-drag-unit="isDraggable(cell) ? getUnitId(cell) : undefined"
			@dragstart="isDraggable(cell) && onDragStart($event, cell)"
			@dragover="onDragOver($event, cell)"
			@dragleave="dropTarget === getUnitId(cell) && (dropTarget = '')"
			@drop.prevent="isDraggable(cell) && onDrop(cell)"
			@dragend="onDragEnd"
		>
			<button
				v-if="cell.isLeaf"
				type="button"
				class="inline-flex max-w-full min-w-0 items-center gap-1 rounded-xs hover:text-ink-gray-8 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none disabled:cursor-default disabled:hover:text-ink-gray-5"
				:class="sortIcon(cell.columnId) && 'text-accent'"
				:disabled="!canQuery || cell.meta.sortable === false || cell.meta.type === 'index'"
				@click="emit('sort', cell.columnId)"
			>
				<span v-if="cell.meta.lines?.length" class="flex flex-col text-[10px] leading-[1.15] normal-case">
					<span v-for="line in cell.meta.lines" :key="line">{{ line }}</span>
				</span>
				<span v-else class="truncate">{{ cell.meta.label }}</span>
				<Icon v-if="sortIcon(cell.columnId)" :name="sortIcon(cell.columnId)" :size="12" class="shrink-0" />
			</button>
			<span v-else class="flex min-w-0 flex-col">
				<span class="truncate">{{ cell.meta.label }}</span>
				<span v-if="cell.meta.description" class="truncate text-[10px] font-medium tracking-normal normal-case" data-header-description>{{ cell.meta.description }}</span>
			</span>

			<button
				v-if="cell.isLeaf"
				type="button"
				class="size-4 shrink-0 place-items-center rounded-xs text-ink-gray-5 hover:text-ink-gray-8 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
				:class="isFrozen(cell.columnId) ? 'grid' : 'hidden group-hover/header:grid group-focus-within/header:grid pointer-coarse:grid'"
				:aria-label="`${isFrozen(cell.columnId) ? 'Unpin' : 'Pin'} ${cell.meta.label}`"
				:aria-pressed="isFrozen(cell.columnId)"
				:title="isFrozen(cell.columnId) ? 'Unpin column' : 'Pin column'"
				:data-pin="cell.columnId"
				@click.stop="emit('pin', cell.columnId)"
			>
				<Icon :name="isFrozen(cell.columnId) ? 'pinOff' : 'pin'" :size="12" />
			</button>
			<button v-if="cell.isLeaf" type="button" class="absolute top-0 right-0 h-full w-1.5 cursor-col-resize touch-none hover:bg-accent/40" :aria-label="`Resize ${cell.meta.label}`" title="Drag to resize; double-click to reset" @pointerdown.prevent.stop="emit('resize', $event, cell.columnId)" @dblclick.stop="emit('reset-width', cell.columnId)" @keydown.left.prevent="emit('resize', $event, cell.columnId, -10)" @keydown.right.prevent="emit('resize', $event, cell.columnId, 10)" @keydown.home.prevent="emit('reset-width', cell.columnId)" />
		</div>
		<div
			v-if="trailing"
			class="flex items-center justify-center border-b border-outline-gray-1 text-[11px] font-semibold text-ink-gray-5"
			:class="variant === 'report' ? 'bg-surface-gray-1' : 'bg-surface-cards'"
			:style="{ gridColumn: columns.length + offset + 1, gridRow: `1 / span ${headerRows + (showFilters ? 1 : 0)}` }"
			data-header-trailing
		>
			<span class="sr-only">{{ trailing }}</span>
		</div>
		<template v-if="showFilters">
		<div
			v-for="(column, index) in columns"
			:key="`filter-${column.fieldname}`"
			class="border-r border-b border-outline-gray-1 bg-surface-cards px-1.5 py-1 last:border-r-0"
			:class="isFrozen(column.fieldname) && 'sticky z-[2]'"
			:style="{ gridRow: headerRows + 1, gridColumn: index + 1 + offset, ...getFrozenStyle(column.fieldname) }"
		>
			<input
				type="text"
				class="h-7 w-full min-w-0 rounded-sm border border-outline-gray-2 bg-surface-gray-1 px-2 text-[12px] text-ink-gray-8 placeholder:text-ink-gray-4 focus:border-outline-gray-4 focus:outline-none disabled:opacity-50"
				:value="filters[column.fieldname] ?? ''"
				:placeholder="column.type === 'index' ? '' : 'Filter'"
				:aria-label="`Filter ${column.label}`"
				:disabled="!canQuery || column.type === 'index'"
				:data-column-filter="column.fieldname"
				@input="onFilterInput(column.fieldname, $event.target.value)"
			/>
		</div>
		</template>
	</div>
</template>
