<script setup>
import { computed, onBeforeUnmount, ref, useTemplateRef } from "vue"
import { tableFeatures, useTable } from "@tanstack/vue-table"
import { useVirtualizer } from "@tanstack/vue-virtual"
import Icon from "@/components/ui/Icon.vue"
import ListCell from "./ListCell.vue"
import { getAlign, getResizedWidth } from "./format"

const props = defineProps({
	columns: { type: Array, required: true },
	rows: { type: Array, required: true },
	rowKey: { type: String, default: "name" },
	rowNumbers: { type: Array, default: null },
	sort: { type: Object, required: true },
	skeletonRows: { type: Number, default: 0 },
	footer: { type: Object, default: null },
	/** Fusion keeps the header row, shows the empty message in the body and the footer below it. */
	emptyText: { type: String, default: "" },
	clickable: { type: Boolean, default: true },
	selectable: Boolean,
	selected: { type: Array, default: () => [] },
	/** Fusion row type cue: `(row) => css colour` paints a 3px left border and a faint tint. */
	rowAccent: { type: Function, default: null },
})

const emit = defineEmits(["open", "sort", "toggle", "toggle-all", "reorder"])
const SELECT_WIDTH = 47
const VIRTUAL_THRESHOLD = 100
const ROW_HEIGHT = 44
const isAllSelected = computed(() => props.rows.length > 0 && props.rows.every((row) => props.selected.includes(String(row[props.rowKey]))))

const features = tableFeatures({})
const columnDefs = computed(() =>
	props.columns.map((column) => ({ id: column.fieldname, accessorKey: column.fieldname, meta: column })),
)
const table = useTable({
	features,
	columns: columnDefs,
	data: computed(() => props.rows),
	getRowId: (row) => String(row[props.rowKey]),
})
/** Long lists (Pending Orders loads every order) render only the rows in view of the list's scroll container. */
const tableElement = useTemplateRef("tableRoot")
const isVirtual = computed(() => props.rows.length > VIRTUAL_THRESHOLD)
const virtualizer = useVirtualizer(
	computed(() => ({
		count: isVirtual.value ? props.rows.length : 0,
		getScrollElement: () => tableElement.value?.parentElement,
		estimateSize: () => ROW_HEIGHT,
		overscan: 10,
	})),
)
const visibleRows = computed(() => {
	const rows = table.getRowModel().rows
	if (!isVirtual.value) return rows
	return virtualizer.value.getVirtualItems().map((item) => rows[item.index]).filter(Boolean)
})
const padding = computed(() => {
	const items = isVirtual.value ? virtualizer.value.getVirtualItems() : []
	if (!items.length) return { top: 0, bottom: 0 }
	return { top: items[0].start, bottom: virtualizer.value.getTotalSize() - items.at(-1).end }
})
const columnCount = computed(() => props.columns.length + (props.selectable ? 1 : 0))

/** Fusion resizable columns: drag a header edge to widen or narrow it, double-click to reset; not saved. Once a
 * column is resized the table is exactly as wide as its columns (Fusion's "expand" mode), so the edge follows the
 * pointer instead of the browser spreading spare width over every column. */
const widths = ref({})
const getWidth = (column) => widths.value[column.fieldname] ?? column.width ?? 140
const tableWidth = computed(() => props.columns.reduce((sum, column) => sum + getWidth(column), props.selectable ? SELECT_WIDTH : 0))
const isResized = computed(() => Object.keys(widths.value).length > 0)
let stopResize = null

/** Every column keeps the width it has on screen, so the drag starts without a jump. */
function startResize(event, fieldname) {
	stopResize?.()
	const headers = event.currentTarget.closest("tr").querySelectorAll("th[data-column]")
	widths.value = Object.fromEntries([...headers].map((header) => [header.dataset.column, header.getBoundingClientRect().width]))
	const startX = event.clientX
	const startWidth = widths.value[fieldname]
	const move = (moveEvent) => (widths.value = { ...widths.value, [fieldname]: getResizedWidth(startWidth, moveEvent.clientX - startX) })
	stopResize = () => {
		document.removeEventListener("pointermove", move)
		document.removeEventListener("pointerup", stopResize)
		stopResize = null
	}
	document.addEventListener("pointermove", move)
	document.addEventListener("pointerup", stopResize)
}

function resetWidth(fieldname) {
	const { [fieldname]: _reset, ...kept } = widths.value
	widths.value = kept
}

onBeforeUnmount(() => stopResize?.())

/** Drag a header to move its column; the list keeps the order (`useColumnOrder`). */
const dragging = ref("")
const dropTarget = ref("")

function onDragStart(event, fieldname) {
	dragging.value = fieldname
	event.dataTransfer.effectAllowed = "move"
	event.dataTransfer.setData("text/plain", fieldname)
}

function onDragOver(event, fieldname) {
	if (!dragging.value) return
	event.preventDefault()
	dropTarget.value = fieldname
}

function onDrop(fieldname) {
	if (dragging.value && dragging.value !== fieldname) emit("reorder", dragging.value, fieldname)
	onDragEnd()
}

function onDragEnd() {
	dragging.value = dropTarget.value = ""
}

function ariaSort(column) {
	if (props.sort.fieldname !== column.fieldname) return column.sortable ? "none" : undefined
	return props.sort.order === "asc" ? "ascending" : "descending"
}

function onRowKeydown(event, row) {
	if (props.clickable && event.target === event.currentTarget) emit("open", row)
}

function onRowClick(row) {
	if (props.clickable) emit("open", row)
}

const alignClass = { left: "text-left", right: "text-right justify-end", center: "text-center justify-center" }
</script>

<template>
	<table
		ref="tableRoot"
		class="w-full table-fixed border-separate border-spacing-0 text-base"
		:style="{ minWidth: `${tableWidth}px`, width: isResized ? `${tableWidth}px` : undefined }"
	>
		<colgroup>
			<col v-if="selectable" :style="{ width: `${SELECT_WIDTH}px` }" />
			<col v-for="column in columns" :key="column.fieldname" :style="{ width: `${getWidth(column)}px` }" />
		</colgroup>
		<thead class="sticky top-0 z-10 bg-surface-cards">
			<tr v-for="group in table.getHeaderGroups()" :key="group.id">
				<th v-if="selectable" scope="col" class="h-9 border-b border-outline-gray-1 bg-surface-cards px-3 text-left">
					<input type="checkbox" class="checkbox" aria-label="Select all rows" :checked="isAllSelected" @change="emit('toggle-all')" />
				</th>
				<th
					v-for="header in group.headers"
					:key="header.id"
					scope="col"
					:data-column="header.column.id"
					:aria-sort="ariaSort(header.column.columnDef.meta)"
					class="relative h-9 border-b border-outline-gray-1 bg-surface-cards px-3 py-2 text-xs font-medium whitespace-nowrap text-ink-gray-5"
					:class="[
						alignClass[getAlign(header.column.columnDef.meta)],
						'cursor-grab',
						dragging === header.column.id && 'opacity-50',
						dropTarget === header.column.id && dragging !== header.column.id && 'shadow-[inset_0_-2px_0_var(--accent)]',
					]"
					draggable="true"
					@dragstart="onDragStart($event, header.column.id)"
					@dragover="onDragOver($event, header.column.id)"
					@dragleave="dropTarget === header.column.id && (dropTarget = '')"
					@drop.prevent="onDrop(header.column.id)"
					@dragend="onDragEnd"
				>
					<button
						v-if="header.column.columnDef.meta.sortable"
						type="button"
						class="inline-flex max-w-full items-center gap-1 rounded-xs hover:text-ink-gray-8 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
						:class="sort.fieldname === header.column.id && 'text-accent'"
						@click="emit('sort', header.column.id)"
					>
						<span class="truncate">{{ header.column.columnDef.meta.label }}</span>
						<Icon
							v-if="sort.fieldname === header.column.id"
							:name="sort.order === 'asc' ? 'arrowUp' : 'arrowDown'"
							:size="12"
							class="shrink-0"
						/>
					</button>
					<span v-else class="block truncate">{{ header.column.columnDef.meta.label }}</span>
					<span
						role="separator"
						aria-orientation="vertical"
						:aria-label="`Resize ${header.column.columnDef.meta.label} column`"
						title="Drag to resize; double-click to reset"
						class="absolute top-0 right-0 h-full w-1.5 cursor-col-resize touch-none hover:bg-accent/40"
						@pointerdown.prevent.stop="startResize($event, header.column.id)"
						@dblclick.prevent.stop="resetWidth(header.column.id)"
						@click.stop
					/>
				</th>
			</tr>
		</thead>
		<tbody>
			<tr v-if="padding.top" aria-hidden="true"><td :colspan="columnCount" class="p-0" :style="{ height: `${padding.top}px` }" /></tr>
			<tr
				v-for="row in visibleRows"
				:key="row.id"
				:ref="isVirtual ? virtualizer.measureElement : undefined"
				:data-index="row.index"
				:tabindex="clickable ? 0 : undefined"
				class="group h-row outline-none"
				:class="[clickable && 'cursor-pointer', rowAccent && 'bg-[color-mix(in_srgb,var(--row-accent)_3%,transparent)]']"
				:style="rowAccent ? { '--row-accent': rowAccent(row.original) } : undefined"
				:data-row-accent="rowAccent ? rowAccent(row.original) : undefined"
				@click="onRowClick(row.original)"
				@keydown.enter="onRowKeydown($event, row.original)"
			>
				<td
					v-if="selectable"
					class="border-b border-outline-gray-1 px-3 text-left group-hover:bg-surface-gray-1"
					:class="rowAccent && 'shadow-[inset_3px_0_0_var(--row-accent)]'"
					@click.stop
				>
					<input
						type="checkbox"
						class="checkbox"
						:aria-label="`Select ${row.original[rowKey]}`"
						:checked="selected.includes(String(row.original[rowKey]))"
						data-row-select
						@change="emit('toggle', row.original)"
					/>
				</td>
				<td
					v-for="cell in row.getAllCells()"
					:key="cell.id"
					class="border-b border-outline-gray-1 px-3 py-2.5 text-[13px] text-ink-gray-8 transition-colors group-last:border-b-0 group-hover:bg-surface-gray-1 group-focus-visible:bg-surface-gray-1 first:group-hover:shadow-[inset_3px_0_0_var(--accent)]"
					:class="[
						rowAccent && 'first:shadow-[inset_3px_0_0_var(--row-accent)] first:group-hover:shadow-[inset_4px_0_0_var(--row-accent)]',
						alignClass[getAlign(cell.column.columnDef.meta)],
						cell.column.id === rowKey && 'font-medium',
						cell.column.columnDef.meta.strong && 'font-semibold text-ink-gray-9',
						getAlign(cell.column.columnDef.meta) === 'right' && 'tabular-nums',
					]"
				>
					<div class="flex min-w-0" :class="alignClass[getAlign(cell.column.columnDef.meta)]">
						<ListCell :column="cell.column.columnDef.meta" :row="row.original" :row-index="rowNumbers ? rowNumbers[row.index] - 1 : row.index" />
					</div>
				</td>
			</tr>
			<tr v-if="padding.bottom" aria-hidden="true"><td :colspan="columnCount" class="p-0" :style="{ height: `${padding.bottom}px` }" /></tr>
			<tr v-for="index in skeletonRows" :key="`skeleton-${index}`" class="h-row" aria-hidden="true">
				<td v-if="selectable" class="border-b border-outline-gray-1" />
				<td v-for="column in columns" :key="column.fieldname" class="border-b border-outline-gray-1 px-2">
					<div class="h-3 w-3/4 animate-pulse rounded-sm bg-surface-gray-2" />
				</td>
			</tr>
			<tr v-if="emptyText" data-list-empty>
				<td :colspan="columnCount" class="p-0">
					<p class="sticky left-0 grid min-h-40 place-items-center p-4 text-center text-base text-ink-gray-5">{{ emptyText }}</p>
				</td>
			</tr>
		</tbody>
		<tfoot v-if="footer && !skeletonRows" class="sticky bottom-0 z-10 bg-surface-gray-1" data-list-totals>
			<tr class="h-row">
				<td v-if="selectable" class="border-t border-outline-gray-1 bg-surface-gray-1" />
				<td
					v-for="column in columns"
					:key="column.fieldname"
					class="border-t border-outline-gray-1 bg-surface-gray-1 px-2 text-[13px] font-medium whitespace-nowrap text-ink-gray-8 tabular-nums shadow-[0_-3px_8px_rgba(0,0,0,0.06)]"
					:class="alignClass[getAlign(column)]"
				>
					<span class="block truncate" :title="String(footer[column.fieldname] ?? '')">{{ footer[column.fieldname] ?? "" }}</span>
				</td>
			</tr>
		</tfoot>
	</table>
</template>
