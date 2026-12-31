<script setup>
import { attributeSubtitle } from "@/utils/item-attributes"
import { vStickyColumns } from "@/components/ui/sticky-columns"
import { computed, ref, useTemplateRef } from "vue"
import { useVirtualizer } from "@tanstack/vue-virtual"
import { formatQuantity as formatNumber } from "@/components/list/format"
import Icon from "@/components/ui/Icon.vue"
import { getQuantityTables } from "./quantity-sets"
import SizeHeader from "./SizeHeader.vue"
import { getFallbackTables, getGridRows, getHeaderColumns, getSizeColumns, getSlotLabel, sortRows } from "./grid"

const VIRTUAL_THRESHOLD = 100
const ROW_HEIGHT = 44
const WIDTHS = { serial: 48, item: 160, extra: 112, slot: 54, attribute: 110, quantity: 64, total: 72, trailing: 60, rowSet: 64 }

const props = defineProps({
	grid: { type: Object, required: true },
	/** Retail documents show several named quantity rows under each item, grouped by size type. */
	quantitySets: { type: Array, default: () => [] },
	set: { type: String, default: "original" },
	quantityLabel: { type: String, default: "Total Boxes" },
	showTotal: Boolean,
	columnTotals: Boolean,
	/** Columns before the Item Name (e.g. the order of an order process line). */
	leadingColumns: { type: Array, default: () => [] },
	extraColumns: { type: Array, default: () => [] },
	/** `span` columns cover all row sets of an item; `sticky: "right"` stays in view on desktop. */
	trailingColumns: { type: Array, default: () => [] },
	/** Sub-rows of each item in the size columns (`{key, label}`); a set's values are `group[key]`. */
	rowSets: { type: Array, default: () => [] },
	/** Size type names whose labels stack in the header; columns no row or header line uses are dropped. */
	headerTypes: { type: Array, default: null },
	/** `(group, set, label) => ({ class, title })` for one size cell. */
	cellAttrs: { type: Function, default: null },
	/** `(group) => classes` replacing the zebra and selection tones of an item's cells. */
	rowClass: { type: Function, default: null },
	widths: { type: Object, default: () => ({}) },
	serial: { type: Boolean, default: true },
	draggableRows: Boolean,
	clickable: Boolean,
	compact: Boolean,
	documentScroll: { type: Boolean, default: true },
	editable: Boolean,
	showZero: Boolean,
	selectedKey: { type: String, default: "" },
	selectedKeys: { type: Array, default: () => [] },
	/** Fusion order grid sorts by quantity; the packing slip grid does not. */
	sortable: { type: Boolean, default: true },
})

const emit = defineEmits(["row-click", "quantity-change", "row-dragstart", "row-dragend", "row-drop"])

const width = computed(() => ({ ...WIDTHS, ...props.widths }))
const sortOrder = ref(props.sortable ? "desc" : null)
const quantityTables = computed(() => getQuantityTables(props.grid, props.quantitySets))
const scroller = useTemplateRef("scroller")
const rows = computed(() => sortRows(getGridRows(props.grid.groups, props.set), sortOrder.value))
const sizedRows = computed(() => rows.value.filter((row) => row.group.size_type))
const sets = computed(() => (props.rowSets.length ? props.rowSets : [null]))
const hasSetLabels = computed(() => props.rowSets.some((set) => set.label))
const isSticky = computed(() => props.serial && !props.leadingColumns.length)

const headers = computed(() => {
	if (!props.headerTypes) return getSizeColumns(props.grid.size_types, sizedRows.value.map((row) => row.group.size_type))
	return getHeaderColumns(props.grid.size_types, props.headerTypes, sizedRows.value.map((row) => row.group.size_type))
})

/** One table for sized rows (slot columns) and one per attribute set otherwise (value columns). */
const tables = computed(() => [
	...(sizedRows.value.length ? [{ key: "sized", sized: true, attributes: [], columns: headers.value.map((column) => ({ key: column.slot, slot: column.slot, lines: column.lines })), rows: sizedRows.value }] : []),
	...getFallbackTables(rows.value).map((table) => ({ ...table, sized: false, columns: table.values.map((value) => ({ key: value, value, lines: [value] })) })),
])
const isVirtual = computed(() => !props.documentScroll && !props.rowSets.length && sizedRows.value.length > VIRTUAL_THRESHOLD)

const virtualizer = useVirtualizer(
	computed(() => ({
		count: isVirtual.value ? sizedRows.value.length : 0,
		getScrollElement: () => scroller.value?.[0],
		estimateSize: () => ROW_HEIGHT,
		overscan: 8,
	})),
)

function visibleRows(table) {
	if (!table.sized || !isVirtual.value) return table.rows.map((row, index) => ({ row, index }))
	return virtualizer.value.getVirtualItems().map((item) => ({ row: table.rows[item.index], index: item.index }))
}
const padding = computed(() => {
	const items = isVirtual.value ? virtualizer.value.getVirtualItems() : []
	if (!items.length) return { top: 0, bottom: 0 }
	return { top: items[0].start, bottom: virtualizer.value.getTotalSize() - items.at(-1).end }
})

const leadCount = computed(() => (props.serial ? 1 : 0) + props.leadingColumns.length + 1 + props.extraColumns.length + (hasSetLabels.value ? 1 : 0))
const columnCount = (table) => leadCount.value + table.attributes.length + table.columns.length + 1 + (props.showTotal ? 1 : 0) + props.trailingColumns.length

function getMinWidth(table) {
	const w = width.value
	const fixed = (props.serial ? w.serial : 0) + props.leadingColumns.reduce((sum, column) => sum + (column.width ?? w.extra), 0) + w.item
	const extras = props.extraColumns.length * w.extra + (hasSetLabels.value ? w.rowSet : 0) + props.trailingColumns.reduce((sum, column) => sum + (column.width ?? w.trailing), 0)
	const middle = table.sized ? table.columns.length * w.slot : table.attributes.length * w.attribute + table.columns.length * w.quantity
	return fixed + extras + middle + w.quantity + (props.showTotal ? w.total : 0)
}

function toggleSort() {
	sortOrder.value = sortOrder.value === "desc" ? "asc" : "desc"
}

/** A per-size map is summed; a plain number (e.g. the order line multiplier) shows as is. */
function trailingValue(row, key) {
	const value = row.group[key]
	if (typeof value === "number") return value
	return Object.values(value ?? {}).reduce((total, cell) => total + cell, 0)
}

const cellLabel = (table, row, column) => (table.sized ? getSlotLabel(props.grid.size_types, row.group.size_type, column.slot) : column.value)
const setValues = (row, set) => (set ? row.group[set.key] ?? {} : row.values)
const setTotal = (row, set) => (set ? Object.values(setValues(row, set)).reduce((sum, value) => sum + (Number(value) || 0), 0) : row.total)
const cellValue = (row, set, label) => (label ? setValues(row, set)[label] : null)
function available(row, label) {
	return Boolean(label) && (Object.hasOwn(row.values, label) || row.group.sizes?.includes(label))
}
function cellText(row, set, label) {
	const value = cellValue(row, set, label)
	if (Number(value)) return formatNumber(value)
	return props.showZero && available(row, label) ? "0" : "--"
}
function changeQuantity(row, label, event) {
	emit("quantity-change", { key: row.group.key, label, value: event.target.value === "" ? "" : Number(event.target.value) })
}
const quantityInput = "h-control w-full min-w-0 rounded-sm border border-outline-gray-2 bg-surface-cards px-1 text-center focus:border-accent focus:outline-none"

function attributeText(group) {
	return attributeSubtitle(group.attributes)
}
const hasCommentColumn = computed(() => [...props.extraColumns, ...props.trailingColumns].some((column) => column.key === "comment"))

function onKeydown(event, row) {
	if (props.clickable && event.target === event.currentTarget) {
		event.preventDefault()
		emit("row-click", row.group, event)
	}
}

const cell = "border-b border-r border-outline-gray-1 px-1.5"
const head = "border-b border-r border-outline-gray-2 bg-surface-gray-2 shadow-[inset_0_1px_0_var(--color-outline-gray-2),inset_0_-1px_0_var(--color-outline-gray-2)] px-1.5 py-1 text-[11px] font-semibold text-ink-gray-5"
const STICKY = ["max-md:sticky max-md:left-0 max-md:z-[1]", "max-md:sticky max-md:left-[var(--sticky-first-width)] max-md:z-[1]"]
const sticky = (index) => (isSticky.value ? STICKY[index] : "")
const RIGHT = { head: "md:sticky md:right-0 md:z-[3] md:shadow-[-1px_0_0_var(--color-outline-gray-2)]", cell: "md:sticky md:right-0 md:z-[1] md:shadow-[-1px_0_0_var(--color-outline-gray-2)]" }
const isSelected = (row) => (props.selectedKey && row?.group.key === props.selectedKey) || props.selectedKeys.includes(row?.group.key)
const rowTone = (index, row) => props.rowClass?.(row.group) ?? (isSelected(row) ? "bg-surface-selected" : index % 2 ? "bg-surface-gray-1" : "bg-surface-cards")
const isFirst = (setIndex) => setIndex === 0
</script>

<template>
	<div class="flex min-w-0 flex-col gap-3" :class="compact ? 'text-[12px]' : 'text-[13px]'" data-item-size-grid>
		<template v-if="quantitySets.length">
			<div v-for="table in quantityTables" :key="table.key" class="overflow-auto rounded-lg border border-outline-gray-2" data-quantity-table>
				<table class="retail-quantity-table w-full min-w-max border-collapse text-sm">
					<thead><tr>
						<th :class="head">S.No</th><th :class="head" class="text-left">Item</th><th :class="head" class="text-left">Qty Type</th>
						<th v-for="label in table.headers" :key="label" :class="head" class="text-right">{{ label }}</th><th :class="head" class="text-right">Total</th>
					</tr></thead>
					<tbody>
						<template v-for="({ group, rows: quantityRows }, index) in table.items" :key="group.key">
							<tr v-for="(row, rowIndex) in quantityRows" :key="row.key" :class="row.key === 'dealer_stock' ? 'bg-surface-gray-1/45' : row.key === 'summarized_quantity' ? 'bg-surface-green-2/5' : 'bg-surface-cards'" data-quantity-row>
								<td v-if="rowIndex === 0" :rowspan="quantityRows.length" :class="cell" class="p-2 text-right">{{ index + 1 }}</td>
								<td v-if="rowIndex === 0" :rowspan="quantityRows.length" :class="cell" class="p-2 font-semibold"><span class="block max-w-36 break-words whitespace-normal md:max-w-80">{{ group.product_name }}</span></td>
								<td :class="cell" class="p-2 text-ink-gray-5">{{ row.label }}</td>
								<td v-for="label in table.headers" :key="label" :class="cell" class="p-2 text-right tabular-nums">{{ Number(row.values[label]) || '—' }}</td>
								<td :class="cell" class="p-2 text-right font-semibold tabular-nums">{{ formatNumber(row.total) }}</td>
							</tr>
						</template>
					</tbody>
				</table>
			</div>
			<p v-if="!quantityTables.length" class="p-8 text-center text-sm text-ink-gray-5">No items in this retail order.</p>
		</template>
		<div
			v-for="table in quantitySets.length ? [] : tables"
			:key="table.key"
			:ref="table.sized ? 'scroller' : undefined"
			:class="!documentScroll && 'max-h-[min(68vh,48rem)]'"
			class="isolate overflow-x-auto rounded-md border-t border-l border-outline-gray-2 bg-surface-cards"
			:data-fallback-table="table.sized ? undefined : ''"
		>
			<table v-sticky-columns class="w-full table-fixed border-separate border-spacing-0" :style="{ minWidth: `${getMinWidth(table)}px` }">
				<colgroup>
					<col v-if="serial" :style="{ width: `${width.serial}px` }" />
					<col v-for="column in leadingColumns" :key="column.key" :style="{ width: `${column.width ?? width.extra}px` }" />
					<col :style="{ width: `${width.item}px` }" />
					<col v-for="column in extraColumns" :key="column.key" :style="{ width: `${width.extra}px` }" />
					<col v-if="hasSetLabels" :style="{ width: `${width.rowSet}px` }" />
					<col v-for="attribute in table.attributes" :key="attribute" :style="{ width: `${width.attribute}px` }" />
					<col v-for="column in table.columns" :key="column.key" :style="{ width: `${table.sized ? width.slot : width.quantity}px` }" />
					<col :style="{ width: `${width.quantity}px` }" />
					<col v-if="showTotal" :style="{ width: `${width.total}px` }" />
					<col v-for="column in trailingColumns" :key="column.key" :style="{ width: `${column.width ?? width.trailing}px` }" />
				</colgroup>
				<thead class="sticky top-0 z-[2]">
					<tr>
						<th v-if="serial" scope="col" :class="[head, sticky(0)]" class="text-center">S.No</th>
						<th v-for="column in leadingColumns" :key="column.key" scope="col" :class="head" class="text-center">{{ column.label }}</th>
						<th scope="col" :class="[head, sticky(1)]" class="text-left"><slot name="item-header" :table="table">Item Name</slot></th>
						<th v-for="column in extraColumns" :key="column.key" scope="col" :class="head" class="text-left">{{ column.label }}</th>
						<th v-if="hasSetLabels" scope="col" :class="head" aria-label="Quantity type" />
						<th v-for="attribute in table.attributes" :key="attribute" scope="col" :class="head" class="text-center">{{ attribute }}</th>
						<th
							v-for="(column, index) in table.columns"
							:key="column.key"
							scope="col"
							:class="head"
							class="px-0.5 text-center text-[10px] leading-tight"
							:data-slot-header="table.sized ? index + 1 : undefined"
						>
							<SizeHeader v-if="table.sized" :lines="column.lines" /><template v-else>{{ column.value }}</template>
						</th>
						<th v-if="!sortable" scope="col" :class="head" class="text-center">{{ quantityLabel }}</th>
						<th v-else scope="col" :class="head" class="text-center" :aria-sort="sortOrder ? `${sortOrder}ending` : 'none'">
							<button
								type="button"
								class="inline-flex w-full items-center justify-center gap-0.5 rounded-xs leading-tight hover:text-ink-gray-8 focus-visible:ring-2 focus-visible:ring-outline-gray-3 focus-visible:outline-none"
								:aria-label="`Sort by ${quantityLabel}`"
								@click="toggleSort"
							>
								{{ quantityLabel }}
								<Icon :name="sortOrder === 'asc' ? 'arrowUp' : 'arrowDown'" :size="11" class="shrink-0" :class="!sortOrder && 'opacity-40'" />
							</button>
						</th>
						<th v-if="showTotal" scope="col" :class="head" class="text-center">Total</th>
						<th v-for="column in trailingColumns" :key="column.key" scope="col" :class="[head, column.sticky === 'right' && RIGHT.head]" class="text-center">{{ column.label }}</th>
					</tr>
				</thead>
				<tbody>
					<tr v-if="table.sized && padding.top" aria-hidden="true"><td :colspan="columnCount(table)" :style="{ height: `${padding.top}px` }" /></tr>
					<template v-for="{ row, index } in visibleRows(table)" :key="row.group.key">
						<tr
							v-for="(set, setIndex) in sets"
							:key="set?.key ?? 'row'"
							:style="{ height: `${ROW_HEIGHT}px` }"
							:class="[clickable && 'cursor-pointer', clickable && !isSelected(row) && !rowClass && 'hover:[&>td]:bg-surface-gray-2', draggableRows && 'cursor-move']"
							:tabindex="clickable && isFirst(setIndex) ? 0 : undefined"
							:role="clickable ? 'button' : undefined"
							:aria-pressed="clickable && (selectedKey || selectedKeys.length) ? isSelected(row) : undefined"
							:draggable="draggableRows && isFirst(setIndex) ? 'true' : undefined"
							:data-grid-row="isFirst(setIndex) ? '' : undefined"
							:data-row-set="set?.key"
							@click="clickable && emit('row-click', row.group, $event)"
							@keydown.enter="onKeydown($event, row)"
							@keydown.space="onKeydown($event, row)"
							@dragstart="draggableRows && emit('row-dragstart', row.group, $event)"
							@dragend="draggableRows && emit('row-dragend', row.group)"
							@dragover="draggableRows && $event.preventDefault()"
							@drop.prevent="draggableRows && emit('row-drop', row.group)"
						>
							<template v-if="isFirst(setIndex)">
								<td v-if="serial" :rowspan="sets.length" :class="[cell, sticky(0), rowTone(index, row)]" class="text-center text-ink-gray-5 tabular-nums">{{ index + 1 }}</td>
								<td v-for="column in leadingColumns" :key="column.key" :rowspan="sets.length" :class="[cell, rowTone(index, row)]" class="py-1"><slot name="leading" :group="row.group" :column="column">{{ row.group[column.key] ?? "—" }}</slot></td>
								<td :rowspan="sets.length" :class="[cell, sticky(1), rowTone(index, row)]" class="py-1 text-ink-gray-9">
									<slot name="item" :group="row.group">
										<span class="block leading-tight break-words">{{ row.group.product_name }}</span>
										<span v-if="table.sized && attributeText(row.group)" class="block truncate text-2xs text-ink-gray-5">{{ attributeText(row.group) }}</span>
										<span v-if="row.group.comment && !hasCommentColumn" :title="row.group.comment" class="block whitespace-pre-wrap break-words text-2xs text-ink-gray-5" data-line-comment>{{ row.group.comment }}</span>
									</slot>
								</td>
								<td v-for="column in extraColumns" :key="column.key" :rowspan="sets.length" :class="[cell, rowTone(index, row)]"><slot name="extra" :group="row.group" :column="column">{{ row.group[column.key] ?? "—" }}</slot></td>
							</template>
							<td v-if="hasSetLabels" :class="[cell, rowTone(index, row)]" class="text-xs text-ink-gray-5">{{ set?.label }}</td>
							<template v-if="isFirst(setIndex)">
								<td v-for="attribute in table.attributes" :key="attribute" :rowspan="sets.length" :class="[cell, rowTone(index, row)]" class="text-center">{{ row.group.attributes?.[attribute] || "--" }}</td>
							</template>
							<td
								v-for="column in table.columns"
								:key="column.key"
								:class="[cell, rowTone(index, row), cellAttrs?.(row.group, set, cellLabel(table, row, column))?.class ?? (Number(cellValue(row, set, cellLabel(table, row, column))) ? 'text-ink-gray-9' : 'text-ink-gray-4')]"
								:title="cellAttrs?.(row.group, set, cellLabel(table, row, column))?.title"
								class="px-0.5 text-center tabular-nums"
							>
								<slot name="cell" :group="row.group" :set="set" :label="cellLabel(table, row, column)" :value="cellValue(row, set, cellLabel(table, row, column))" :available="available(row, cellLabel(table, row, column))">
									<input v-if="editable && !set && available(row, cellLabel(table, row, column))" :value="row.values[cellLabel(table, row, column)]" type="number" min="0" step="1" :class="quantityInput" :aria-label="`${row.group.product_name} ${cellLabel(table, row, column)} quantity`" :data-field="`quantity-${cellLabel(table, row, column)}`" @input="changeQuantity(row, cellLabel(table, row, column), $event)" />
									<template v-else>{{ cellText(row, set, cellLabel(table, row, column)) }}</template>
								</slot>
							</td>
							<td :class="[cell, rowTone(index, row)]" class="text-center font-medium text-ink-gray-9 tabular-nums"><slot name="total" :group="row.group" :set="set" :total="setTotal(row, set)">{{ formatNumber(setTotal(row, set)) }}</slot></td>
							<td v-if="showTotal" :class="[cell, rowTone(index, row)]" class="text-center font-medium text-ink-blue-3 tabular-nums">{{ formatNumber(setTotal(row, set)) }}</td>
							<template v-for="column in trailingColumns" :key="column.key">
								<td
									v-if="!column.span || isFirst(setIndex)"
									:rowspan="column.span ? sets.length : undefined"
									:class="[cell, rowTone(index, row), column.tone, column.sticky === 'right' && RIGHT.cell]"
									class="text-center tabular-nums"
									:title="column.title?.(row.group) || undefined"
								>
									<slot name="trailing" :group="row.group" :column="column" :set="set"><span v-if="column.type === 'text'" class="block whitespace-pre-wrap break-words text-left">{{ row.group[column.key] || "—" }}</span><template v-else>{{ column.hideZero && !trailingValue(row, column.key) ? "" : formatNumber(trailingValue(row, column.key)) }}</template></slot>
								</td>
							</template>
						</tr>
					</template>
					<tr v-if="table.sized && padding.bottom" aria-hidden="true"><td :colspan="columnCount(table)" :style="{ height: `${padding.bottom}px` }" /></tr>
				</tbody>
				<tfoot v-if="columnTotals">
					<tr class="bg-surface-gray-2 font-semibold">
						<td :colspan="leadCount + table.attributes.length" :class="cell" class="py-2">Total</td>
						<td v-for="column in table.columns" :key="column.key" :class="cell" class="text-center tabular-nums">{{ formatNumber(table.rows.reduce((sum, row) => sum + Number(cellValue(row, null, cellLabel(table, row, column)) || 0), 0)) }}</td>
						<td :class="cell" class="text-center tabular-nums">{{ formatNumber(table.rows.reduce((sum, row) => sum + row.total, 0)) }}</td>
						<td v-if="showTotal" :class="cell" class="text-center tabular-nums">{{ formatNumber(table.rows.reduce((sum, row) => sum + row.total, 0)) }}</td>
						<td v-for="column in trailingColumns" :key="column.key" :class="cell" />
					</tr>
				</tfoot>
			</table>
		</div>
	</div>
</template>

<style scoped>
.retail-quantity-table th, .retail-quantity-table td { padding: 0.5rem 0.65rem; vertical-align: middle; }
.retail-quantity-table th { font-size: 0.75rem; text-align: left; white-space: nowrap; }
.retail-quantity-table tr > :last-child { border-right: 0; }
.retail-quantity-table tbody tr:last-child > td { border-bottom: 0; }
</style>
