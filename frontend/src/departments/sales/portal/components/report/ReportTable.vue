<script setup>
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, useTemplateRef, watch } from "vue"
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui"
import { portalTarget } from "@/utils/portal-target"
import ListCell from "@/components/list/ListCell.vue"
import Icon from "@/components/ui/Icon.vue"
import { formatCell, formatDate, getAlign, getResizedWidth, isCustomerColumn } from "@/components/list/format"
import { KIND_FIELD } from "./engine/engine"
import { getSelectedCells, toClipboardTable } from "./copy"
import ReportHeader from "./ReportHeader.vue"
import { getRowWindow, getScrollModel } from "./scroll"
import { getCellTone, getSignedText } from "./view"

/**
 * Virtual report body: only the visible rows exist in the DOM, read from the engine worker in windows.
 * Scaled scrolling keeps 1M rows inside every browser's height limit. Span columns merge runs of a group.
 */
const props = defineProps({
	columns: { type: Array, required: true },
	header: { type: Array, default: () => [] },
	rowCount: { type: Number, required: true },
	version: { type: Number, required: true },
	fetchRows: { type: Function, required: true },
	totals: { type: Object, default: () => ({}) },
	sort: { type: Object, default: null },
	filters: { type: Object, required: true },
	canQuery: Boolean,
	showFilters: Boolean,
	spanFields: { type: Array, default: () => [] },
	isGrouped: Boolean,
	clickable: Boolean,
	totalLabel: { type: String, default: "Total" },
	/** Shown in the body under the header when the run has no rows, as in Fusion. */
	emptyText: { type: String, default: "" },
	variant: { type: String, default: "list" },
	/** Row checkboxes (Fusion picklist selection): the selected keys and each row's key. */
	selectedKeys: { type: Set, default: null },
	rowKey: { type: Function, default: null },
	/** The header checkbox: "none", "some" or "all" rows selected; a click emits `select-all` (true to select). */
	selectionState: { type: String, default: "none" },
	/** A trailing icon button per row (Fusion's row menu), `{ icon, label }`; a click emits `row-action`. With
	 * `items` (`{ key, label, icon }`) it opens a menu, and the chosen item is emitted after the row. */
	rowAction: { type: Object, default: null },
	/** Drag header cells to reorder the columns; the parent keeps the order (`useColumnOrder`). */
	reorderable: Boolean,
	/** Groups collapse (Fusion's grouped table): a leading chevron per subtotal row and Expand all in the header. */
	collapsible: Boolean,
	isAllExpanded: Boolean,
})
const emit = defineEmits(["sort", "filter", "row-click", "row-action", "reorder", "toggle", "expand-all", "select-all"])
const FETCH_MARGIN = 150
const DEFAULT_ROW_HEIGHT = 44
const CHECK_WIDTH = 42
const TOGGLE_WIDTH = 40
const LEVEL_INDENT = 10
const ACTION_WIDTH = 56
/** Fusion FReportGrid rows: 38px body and 34px header rows. */
const REPORT_ROW_CLASS = "[--row-height:38px]"

const scroller = useTemplateRef("scroller")
const headerBox = useTemplateRef("headerBox")
const totalsBox = useTemplateRef("totalsBox")
const scrollTop = ref(0)
const viewportHeight = ref(600)
const rowHeight = ref(DEFAULT_ROW_HEIGHT)
const cache = shallowRef({ start: 0, rows: [] })
let fetchTicket = 0
let resizeObserver = null

const isSelectable = computed(() => Boolean(props.selectedKeys && props.rowKey))
const hasToggles = computed(() => props.collapsible)
const leadingWidth = computed(() => (isSelectable.value ? CHECK_WIDTH : hasToggles.value ? TOGGLE_WIDTH : 0))
const widths = ref({})
let stopResize = null
const columnWidth = (column) => widths.value[column.fieldname] ?? column.width ?? 120
const resized = computed(() => Object.keys(widths.value).length > 0)
const gridTemplate = computed(() => [
	...(leadingWidth.value ? [`${leadingWidth.value}px`] : []),
	...props.columns.map((column) => resized.value ? `${columnWidth(column)}px` : `minmax(${columnWidth(column)}px, ${columnWidth(column)}fr)`),
	...(props.rowAction ? [`${ACTION_WIDTH}px`] : []),
].join(" "))
const totalWidth = computed(() =>
	props.columns.reduce((sum, column) => sum + columnWidth(column), leadingWidth.value + (props.rowAction ? ACTION_WIDTH : 0)),
)
function startResize(event, fieldname, keyboardDelta) {
	stopResize?.()
	const cell = event.currentTarget.closest('[data-header-cell]')
	const startWidth = cell.getBoundingClientRect().width || columnWidth(props.columns.find((column) => column.fieldname === fieldname))
	if (!resized.value) {
		widths.value = Object.fromEntries(props.columns.map((column) => {
			const header = [...headerBox.value.querySelectorAll('[data-header-cell]')].find((item) => item.dataset.headerCell === column.fieldname)
			return [column.fieldname, header?.getBoundingClientRect().width || columnWidth(column)]
		}))
	}
	if (keyboardDelta) { widths.value[fieldname] = getResizedWidth(startWidth, keyboardDelta); return }
	const move = (next) => { widths.value[fieldname] = getResizedWidth(startWidth, next.clientX - event.clientX) }
	stopResize = () => {
		document.removeEventListener('pointermove', move)
		document.removeEventListener('pointerup', stopResize)
		document.removeEventListener('pointercancel', stopResize)
		stopResize = null
	}
	document.addEventListener('pointermove', move)
	document.addEventListener('pointerup', stopResize)
	document.addEventListener('pointercancel', stopResize)
}
/** Fusion's per-column freeze: a pinned column sticks at the left, after the pinned columns before it. The first
 * column starts pinned. Offsets use the rendered header widths, since unresized columns stretch. */
const pinned = ref(new Set())
const cellWidths = ref({})
watch(() => props.columns[0]?.fieldname, (fieldname) => (pinned.value = new Set(fieldname ? [fieldname] : [])), { immediate: true })
const frozenLeft = computed(() => {
	const offsets = {}
	let left = leadingWidth.value
	for (const column of props.columns) {
		if (!pinned.value.has(column.fieldname)) continue
		offsets[column.fieldname] = left
		left += cellWidths.value[column.fieldname] ?? columnWidth(column)
	}
	return offsets
})
const getFrozenStyle = (column) => (column.fieldname in frozenLeft.value ? { left: `${frozenLeft.value[column.fieldname]}px` } : undefined)

function togglePin(fieldname) {
	const next = new Set(pinned.value)
	if (!next.delete(fieldname)) next.add(fieldname)
	pinned.value = next
}

function measureWidths() {
	const cells = headerBox.value?.querySelectorAll("[data-header-cell]") ?? []
	cellWidths.value = Object.fromEntries([...cells].map((cell) => [cell.dataset.headerCell, cell.getBoundingClientRect().width]))
}

function resetWidth(fieldname) {
	const next = { ...widths.value }
	delete next[fieldname]
	widths.value = next
}
onBeforeUnmount(() => stopResize?.())
const model = computed(() => getScrollModel({ rowCount: props.rowCount, rowHeight: rowHeight.value, viewportHeight: viewportHeight.value }))
const rowWindow = computed(() =>
	getRowWindow({ scrollTop: scrollTop.value, viewportHeight: viewportHeight.value, rowCount: props.rowCount, rowHeight: rowHeight.value, model: model.value }),
)
/** Rows of the window; positions not fetched yet render as placeholders until the worker answers. */
const visibleRows = computed(() => {
	const { start, end } = rowWindow.value
	const { start: cacheStart, rows } = cache.value
	return Array.from({ length: Math.max(0, end - start) }, (_, index) => {
		const position = start + index
		return rows[position - cacheStart] ?? { position, isPlaceholder: true }
	})
})
/** Totals of hidden columns (a summary tile's) show no footer. */
const hasTotals = computed(() => props.columns.some((column) => column.fieldname in props.totals))
const spanSet = computed(() => new Set(props.isGrouped ? props.spanFields : []))

async function loadWindow({ force = false } = {}) {
	const { start, end } = rowWindow.value
	const cached = cache.value
	const isCovered = start >= cached.start && end <= cached.start + cached.rows.length
	if (!force && (isCovered || end <= start)) return
	const ticket = ++fetchTicket
	const from = Math.max(0, start - FETCH_MARGIN)
	const rows = await props.fetchRows(from, end - from + FETCH_MARGIN)
	if (ticket === fetchTicket && rows) cache.value = { start: from, rows }
}

watch(rowWindow, () => loadWindow())
watch(
	() => props.version,
	() => {
		cache.value = { start: 0, rows: [] }
		loadWindow({ force: true })
	},
)

function onScroll() {
	// A queued scroll can arrive after switching report tabs removed the table.
	if (scroller.value) scrollTop.value = scroller.value.scrollTop
}

function getTop(row) {
	return rowWindow.value.offset + (row.position - rowWindow.value.start) * rowHeight.value
}

/** A span cell is drawn on its run's first visible row, as tall as the run's rows in the window. */
function getSpanHeight(row) {
	const firstVisible = Math.max(row.run.start, rowWindow.value.start)
	if (row.position !== firstVisible) return 0
	return (Math.min(row.run.end, rowWindow.value.end - 1) - row.position + 1) * rowHeight.value
}

/** Plain cell text; only customer and status cells mount a component (the Fusion customer tooltip, status pill). */
function getCellText(column, row) {
	if (column.type === "index") return String(row.position + 1)
	const value = row.values[column.fieldname]
	return value === null && column.empty ? column.empty : getSignedText(column, value, formatCell(column, row.values))
}

/** The cell that draws a merged span: its run's first visible row, in a span column. */
function isSpanAnchor(column, row) {
	return !row.isPlaceholder && spanSet.value.has(column.fieldname) && Boolean(row.run) && getSpanHeight(row) > 0
}

/** The leading columns without a total share one label cell, as Fusion's colspan TOTAL. */
const labelSpan = computed(() => Math.max(props.columns.findIndex((column) => column.fieldname in props.totals), 1))
const totalCells = computed(() => props.columns.slice(labelSpan.value - 1))

function totalText(column, index) {
	if (index === 0 && !(column.fieldname in props.totals)) return props.totalLabel
	if (!(column.fieldname in props.totals)) return ""
	const value = props.totals[column.fieldname]
	return getSignedText(column, value, formatCell(column, { [column.fieldname]: value }))
}

/** The open row menu's row position: one menu at a time. */
const menuRow = ref(null)

function chooseMenuItem(row, item) {
	menuRow.value = null
	emit("row-action", row.values, item)
}

function isSelected(row) {
	return isSelectable.value && !row.isPlaceholder && props.selectedKeys.has(props.rowKey(row.values))
}

/** A subtotal row of a collapsible report opens or closes its group, as Fusion's group header row. */
function onRowClick(row) {
	if (hasToggles.value && row.group) emit("toggle", row.row)
	else if (props.clickable && !row.isPlaceholder) emit("row-click", row.values)
}

/** Copies a drag across cells as rows of tab-separated cells, as a `<table>` would; one cell's text copies natively. */
function onCopy(event) {
	const selection = getSelection()
	const rows = selection.rangeCount ? getSelectedCells(selection.getRangeAt(0), scroller.value) : null
	if (!rows) return
	const { text, html } = toClipboardTable(rows)
	event.clipboardData.setData("text/plain", text)
	event.clipboardData.setData("text/html", html)
	event.preventDefault()
}

function onRowKeydown(event, row) {
	if (event.target !== event.currentTarget) return
	event.preventDefault()
	onRowClick(row)
}

function scrollToTop() {
	if (scroller.value) scroller.value.scrollTop = 0
	scrollTop.value = 0
}

/** The body's visible height: the scroll box minus the sticky header and totals rows. */
function measure() {
	if (!scroller.value) return
	const chrome = (headerBox.value?.offsetHeight ?? 0) + (totalsBox.value?.offsetHeight ?? 0)
	viewportHeight.value = Math.max(rowHeight.value, scroller.value.clientHeight - chrome)
	measureWidths()
}

onMounted(() => {
	rowHeight.value = Number.parseFloat(getComputedStyle(scroller.value).getPropertyValue("--row-height")) || DEFAULT_ROW_HEIGHT
	// Pending details stack the reason, comments and scheduled date in one cell.
	if (props.columns.some((column) => column.fieldname === "pending_reason")) rowHeight.value = Math.max(rowHeight.value, 60)
	resizeObserver = new ResizeObserver(measure)
	resizeObserver.observe(scroller.value)
	resizeObserver.observe(headerBox.value)
	measure()
	loadWindow({ force: true })
})
watch(() => hasTotals.value && props.rowCount > 0, () => requestAnimationFrame(measure))
onBeforeUnmount(() => resizeObserver?.disconnect())

defineExpose({ scrollToTop })

const alignClass = { left: "justify-start", right: "justify-end tabular-nums", center: "justify-center tabular-nums" }
/** Fusion stock status underline; any other status is unknown (grey). */
const STATUS_TONES = {
	avail: "shadow-[inset_0_-5px_0_var(--surface-green-3)]",
	warn: "shadow-[inset_0_-5px_0_var(--surface-amber-3)]",
	not_avail: "shadow-[inset_0_-5px_0_var(--surface-red-5)]",
}
const UNKNOWN_TONE = "shadow-[inset_0_-5px_0_var(--outline-gray-3)]"
const STATUS_LABELS = { avail: "Available", warn: "Limited", not_avail: "Unavailable" }

function getStatus(column, row) {
	return column.indicator && !row.isPlaceholder ? row.values[column.indicator] : null
}

function getStatusTitle(column, row) {
	const status = getStatus(column, row)
	return status ? `Stock status: ${STATUS_LABELS[status] ?? "Unknown"}` : undefined
}
</script>

<template>
	<div
		ref="scroller"
		role="table"
		:aria-rowcount="rowCount"
		class="relative isolate min-h-0 min-w-0 overflow-auto rounded-lg border border-outline-gray-1 bg-surface-cards [container-type:inline-size]"
		:class="variant === 'report' && REPORT_ROW_CLASS"
		data-report-table
		@scroll.passive="onScroll"
		@copy="onCopy"
	>
		<div :style="{ width: `${totalWidth}px`, minWidth: resized ? undefined : '100%' }">
			<div ref="headerBox" class="sticky top-0 z-20 bg-surface-cards">
				<ReportHeader
					:columns="columns"
					:header="header"
					:grid-template="gridTemplate"
					:sort="sort"
					:filters="filters"
					:can-query="canQuery"
					:show-filters="showFilters"
					:frozen-left="frozenLeft"
					@pin="togglePin"
					@resize="startResize"
					@reset-width="resetWidth"
					:variant="variant"
					:leading="leadingWidth > 0"
					:group-toggle="hasToggles ? { isExpanded: isAllExpanded } : null"
					@expand-all="emit('expand-all', $event)"
					:select-all="isSelectable ? { state: selectionState } : null"
					@select-all="emit('select-all', $event)"
					:trailing="rowAction?.label ?? ''"
					:reorderable="reorderable"
					@reorder="(from, to) => emit('reorder', from, to)"
					@sort="emit('sort', $event)"
					@filter="(fieldname, value) => emit('filter', fieldname, value)"
				/>
			</div>
			<div role="rowgroup" class="relative" :style="{ height: `${model.height}px` }">
				<div
					v-for="row in visibleRows"
					:key="row.position"
					role="row"
					:aria-rowindex="row.position + 1"
					class="group absolute left-0 grid w-full"
					:class="(clickable || (hasToggles && row.group)) && 'cursor-pointer focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent-ring'"
					:style="{ top: `${getTop(row)}px`, height: `${rowHeight}px`, gridTemplateColumns: gridTemplate }"
					:tabindex="clickable ? 0 : undefined"
					:data-row="row.position"
					:data-selected="isSelectable ? String(isSelected(row)) : undefined"
					@click="onRowClick(row)"
					@keydown.enter="onRowKeydown($event, row)"
					@keydown.space="onRowKeydown($event, row)"
				>
					<div
						v-if="hasToggles && (row.group || !isSelectable)"
						role="cell"
						class="sticky left-0 z-[4] flex items-center border-b border-outline-gray-1 bg-surface-cards group-hover:bg-surface-gray-2"
					>
						<button
							v-if="row.group"
							type="button"
							class="grid size-6 place-items-center rounded-sm text-ink-gray-6 hover:bg-surface-gray-3 hover:text-ink-gray-9 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
							:style="{ marginLeft: `${4 + Math.min(row.group.level, 3) * LEVEL_INDENT}px` }"
							:aria-expanded="row.group.isExpanded"
							:aria-label="`${row.group.isExpanded ? 'Collapse' : 'Expand'} group`"
							data-group-toggle
							@click.stop="emit('toggle', row.row)"
						>
							<Icon :name="row.group.isExpanded ? 'chevronDown' : 'chevronRight'" :size="14" />
						</button>
					</div>
					<div
						v-if="isSelectable && !(hasToggles && row.group)"
						role="cell"
						class="sticky left-0 z-[2] flex items-center justify-center border-b border-outline-gray-1"
						:class="isSelected(row) ? 'bg-surface-selected' : 'bg-surface-cards group-hover:bg-surface-gray-2'"
					>
						<input
							v-if="!row.isPlaceholder && row.values[KIND_FIELD] !== 'subtotal'"
							type="checkbox"
							class="size-3.5 cursor-pointer accent-[var(--ink-gray-9,#171717)]"
							:checked="isSelected(row)"
							:aria-label="`Select row ${row.position + 1}`"
							@click.stop="onRowClick(row)"
						/>
					</div>
					<div
						v-for="(column, index) in columns"
						:key="column.fieldname"
						role="cell"
						class="flex min-w-0 items-center border-b border-outline-gray-1"
						:class="[
							isSelected(row) ? 'bg-surface-selected' : 'bg-surface-cards group-hover:bg-surface-gray-2',
							variant === 'report' ? 'border-r px-2.5 text-xs last:border-r-0' : 'px-3 text-[12.4px]',
							alignClass[getAlign(column)],
							column.fieldname in frozenLeft ? 'sticky z-[4]' : 'relative',
							isSpanAnchor(column, row) && (column.fieldname in frozenLeft ? 'z-[5]' : 'z-[1]'),
							getStatus(column, row) && (STATUS_TONES[getStatus(column, row)] ?? UNKNOWN_TONE),
							(!row.isPlaceholder && getCellTone(column, row.values[column.fieldname])) || 'text-ink-gray-7',
							row.values?.[KIND_FIELD] === 'subtotal' && 'font-semibold',
						]"
						:style="getFrozenStyle(column)"
						:title="getStatusTitle(column, row)"
						:data-stock-status="getStatus(column, row) ?? undefined"
						data-cell
					>
						<div v-if="row.isPlaceholder" class="h-3 w-3/4 animate-pulse rounded-sm bg-surface-gray-2" />
						<template v-else-if="spanSet.has(column.fieldname) && row.run">
							<div
								v-if="isSpanAnchor(column, row)"
								class="absolute inset-x-0 top-0 z-[1] flex items-start border-b border-outline-gray-1 bg-surface-cards px-3 pt-3 font-medium text-ink-gray-8"
								:style="{ height: `${getSpanHeight(row)}px` }"
								data-span-cell
							>
								<ListCell :column="column" :row="row.values" :row-index="row.position" />
							</div>
						</template>
						<ListCell v-else-if="isCustomerColumn(column) || column.type === 'link' || column.type === 'status' || column.route || column.struck" :column="column" :row="row.values" :row-index="row.position" />
						<span v-else-if="column.secondaryField" class="flex min-w-0 flex-col" :title="[row.values[column.fieldname], row.values[column.secondaryField]].filter(Boolean).join(': ') || column.empty">
							<span class="truncate">{{ getCellText(column, row) }}</span>
							<span v-if="row.values[column.secondaryField]" class="truncate text-xs text-ink-gray-5">{{ row.values[column.secondaryField] }}</span>
							<span v-if="column.fieldname === 'pending_reason' && row.values.pending_scheduled_date" class="truncate text-xs text-ink-gray-5">{{ formatDate(row.values.pending_scheduled_date) }}</span>
						</span>
						<span v-else class="truncate" :title="getCellText(column, row)">{{ getCellText(column, row) }}</span>
					</div>
					<div
						v-if="rowAction"
						role="cell"
						class="flex items-center justify-center border-b border-outline-gray-1"
						:class="isSelected(row) ? 'bg-surface-selected' : 'bg-surface-cards group-hover:bg-surface-gray-2'"
					>
						<PopoverRoot
							v-if="rowAction.items && !row.isPlaceholder && row.values[KIND_FIELD] !== 'subtotal'"
							:open="menuRow === row.position"
							@update:open="menuRow = $event ? row.position : null"
						>
							<PopoverTrigger
								class="grid size-7 place-items-center rounded-sm text-ink-gray-6 hover:bg-surface-gray-3 hover:text-ink-gray-9 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
								:title="rowAction.label"
								:aria-label="`${rowAction.label} row ${row.position + 1}`"
								data-row-action
								@click.stop
							>
								<Icon :name="rowAction.icon" :size="14" />
							</PopoverTrigger>
							<PopoverPortal :to="portalTarget">
								<PopoverContent
									align="end"
									:side-offset="4"
									class="z-[1040] flex min-w-44 flex-col rounded-lg border border-outline-gray-1 bg-surface-modal p-1 shadow-xl"
									role="menu"
								>
									<button
										v-for="item in rowAction.items"
										:key="item.key"
										type="button"
										role="menuitem"
										class="flex w-full items-center gap-2 rounded-[0.4rem] px-2.5 py-2 text-left text-sm text-ink-gray-8 hover:bg-surface-gray-2 focus-visible:bg-surface-gray-2 focus-visible:outline-none"
										:data-row-action-item="item.key"
										@click="chooseMenuItem(row, item)"
									>
										<Icon :name="item.icon" :size="14" />
										{{ item.label }}
									</button>
								</PopoverContent>
							</PopoverPortal>
						</PopoverRoot>
						<button
							v-else-if="!row.isPlaceholder && row.values[KIND_FIELD] !== 'subtotal'"
							type="button"
							class="grid size-7 place-items-center rounded-sm text-ink-gray-6 hover:bg-surface-gray-3 hover:text-ink-gray-9 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
							:title="rowAction.label"
							:aria-label="`${rowAction.label} row ${row.position + 1}`"
							data-row-action
							@click.stop="emit('row-action', row.values)"
						>
							<Icon :name="rowAction.icon" :size="14" />
						</button>
					</div>
				</div>
			</div>
			<p v-if="emptyText && !rowCount" class="sticky left-0 grid min-h-40 w-[100cqi] place-items-center p-4 text-center text-base text-ink-gray-5" data-report-empty>
				{{ emptyText }}
			</p>
			<div
				v-if="hasTotals"
				ref="totalsBox"
				role="row"
				class="sticky bottom-0 z-20 grid bg-surface-gray-1 shadow-[0_-3px_8px_rgba(0,0,0,0.06)]"
				:style="{ gridTemplateColumns: gridTemplate }"
				data-report-totals
			>
				<div
					v-for="(column, index) in totalCells"
					:key="column.fieldname"
					role="cell"
					class="flex h-row min-w-0 items-center border-t border-outline-gray-1 bg-surface-gray-1 px-3 text-[13px] font-medium whitespace-nowrap tabular-nums"
					:class="[
						index === 0 ? [labelSpan === 1 && 'sticky left-0 z-[1]', variant === 'report' ? 'justify-end' : 'justify-start'] : alignClass[getAlign(column)],
						(index > 0 && getCellTone(column, totals[column.fieldname])) || 'text-ink-gray-8',
					]"
					:style="index === 0 ? { gridColumn: `1 / span ${labelSpan + (leadingWidth ? 1 : 0)}` } : undefined"
					:title="totalText(column, index)"
					data-cell
				>
					<span class="truncate">{{ totalText(column, index) }}</span>
				</div>
			</div>
		</div>
	</div>
</template>
