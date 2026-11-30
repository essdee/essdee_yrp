<template>
	<div class="ta-sheet-scroll" role="region" tabindex="0" aria-label="Time and Action sheet">
		<table class="ta-sheet-table" :style="{ width: `${tableWidth}px` }">
			<colgroup><col v-for="column in columns" :key="column.key" :style="{ width: `${column.width}px` }" /></colgroup>
			<thead>
				<tr>
					<th
						v-for="column in columns"
						:key="column.key"
						scope="col"
						draggable="true"
						:data-column="column.key"
						:class="headerClass(column)"
						:style="stickyStyle(column)"
						@dragstart="startDrag($event, column.key)"
						@dragover.prevent="dropTarget = column.key"
						@dragleave="dropTarget === column.key && (dropTarget = '')"
						@drop.prevent="drop(column.key)"
						@dragend="endDrag"
					>
						<span v-if="column.group" class="ta-sheet-head__group">{{ column.group }}</span>
						<span class="ta-sheet-head__label"><i v-if="column.frozen" class="pi pi-lock" aria-label="Frozen" />{{ column.label }}</span>
					</th>
				</tr>
			</thead>
			<tbody>
				<tr v-for="row in renderedRows" :key="row.name">
					<td
						v-for="column in columns"
						:key="column.key"
						:class="cellClass(column, row)"
						:style="stickyStyle(column)"
						@mouseenter="column.group && card?.show($event.currentTarget, row, column.group)"
						@mouseleave="column.group && card?.scheduleHide()"
					>
						<RouterLink v-if="column.kind === 'lot' && row.lot" :to="{ name: PLANNING_ROUTES.lot, params: { lotId: row.lot } }">{{ row.lot }}</RouterLink>
						<RouterLink v-else-if="column.kind === 'time-and-action'" :to="{ name: PLANNING_ROUTES.timeAndActionUpdate, query: { ta: row.name } }">{{ row.name }}</RouterLink>
						<template v-else>{{ cellText(column, row) }}</template>
					</td>
				</tr>
				<tr v-if="unrenderedCount" ref="moreRowsSentinel" class="ta-sheet-more">
					<td :colspan="columns.length"><span>Showing {{ renderedRows.length }} of {{ rows.length }} rows</span><Button label="Show more rows" size="small" severity="secondary" text @click="renderMoreRows" /></td>
				</tr>
			</tbody>
		</table>
		<SheetStepCard ref="card" />
	</div>
</template>

<script setup>
import Button from "primevue/button"
import { computed, ref } from "vue"
import { RouterLink } from "vue-router"

import { useIncrementalRows } from "../../../../composables/useIncrementalRows.js"
import { PLANNING_ROUTES } from "../../planningRoutes.js"
import { cellText, cellTone } from "./sheetColumns.js"
import { frozenOffsets } from "./sheetLayout.js"
import SheetStepCard from "./SheetStepCard.vue"

/** Read-only T&A sheet: sticky header, sticky frozen columns on the left, headers dragged to reorder. */
const props = defineProps({
	columns: { type: Array, required: true },
	rows: { type: Array, required: true },
	today: { type: String, required: true },
})
const emit = defineEmits(["move"])
const card = ref(null)
const dragKey = ref("")
const dropTarget = ref("")
const offsets = computed(() => frozenOffsets(props.columns))
const tableWidth = computed(() => props.columns.reduce((total, column) => total + column.width, 0))
const { renderedRows, unrenderedCount, sentinel: moreRowsSentinel, renderMoreRows } = useIncrementalRows(() => props.rows, { resetOn: () => props.rows })

const stickyStyle = (column) => (column.frozen ? { left: `${offsets.value[column.key]}px` } : undefined)

function headerClass(column) {
	return {
		"is-frozen": column.frozen,
		"is-last-frozen": column.lastFrozen,
		"is-step": Boolean(column.group),
		[`is-band-${column.band}`]: Boolean(column.group),
		"is-number": column.kind === "number" || column.kind === "step-diff",
		"is-drop-target": dropTarget.value === column.key && dragKey.value !== column.key,
		"is-dragging": dragKey.value === column.key,
	}
}

function cellClass(column, row) {
	const tone = cellTone(column, row, props.today)
	return {
		"is-frozen": column.frozen,
		"is-last-frozen": column.lastFrozen,
		[`is-band-${column.band}`]: Boolean(column.group),
		"is-number": column.kind === "number" || column.kind === "step-diff",
		[`ta-tone--${tone}`]: Boolean(tone),
	}
}

function startDrag(event, key) {
	dragKey.value = key
	event.dataTransfer.effectAllowed = "move"
	event.dataTransfer.setData("text/plain", key)
}

function drop(targetKey) {
	if (dragKey.value && dragKey.value !== targetKey) emit("move", dragKey.value, targetKey)
	endDrag()
}

function endDrag() {
	dragKey.value = ""
	dropTarget.value = ""
}
</script>

<style scoped>
.ta-sheet-scroll { max-height: calc(100vh - 230px); min-height: 320px; overflow: auto; border: 1px solid var(--erp-border); border-radius: var(--erp-radius-md); background: var(--erp-surface); }
.ta-sheet-table { border-collapse: separate; border-spacing: 0; table-layout: fixed; font-size: var(--erp-font-size-table); color: var(--erp-text); }
th, td { padding: 7px 9px; border-right: 1px solid var(--erp-border-subtle); border-bottom: 1px solid var(--erp-border-subtle); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; background: var(--erp-surface); text-align: left; }
thead th { position: sticky; top: 0; z-index: 2; background: var(--erp-surface-muted); color: var(--erp-text-secondary); font-weight: 600; cursor: grab; vertical-align: bottom; user-select: none; }
thead th.is-frozen { z-index: 4; }
td.is-frozen { position: sticky; z-index: 1; }
th.is-frozen { position: sticky; }
.is-last-frozen { box-shadow: 2px 0 0 var(--erp-border-strong); }
td.is-band-1 { background: var(--erp-surface-soft); }
th.is-band-1 { background: var(--erp-surface-hover); }
.is-number { text-align: right; font-variant-numeric: tabular-nums; }
.ta-sheet-head__group { display: block; overflow: hidden; text-overflow: ellipsis; font-size: var(--erp-font-size-caption); color: var(--erp-text-muted); text-transform: uppercase; letter-spacing: 0.02em; }
.ta-sheet-head__label { display: inline-flex; align-items: center; gap: 4px; }
.ta-sheet-head__label .pi { font-size: 11px; color: var(--erp-accent); }
th.is-drop-target { box-shadow: inset 3px 0 0 var(--erp-accent); }
th.is-dragging { opacity: 0.5; }
tbody tr:hover td { background: var(--erp-surface-hover); }
td.ta-tone--late { background: var(--erp-danger-soft); color: var(--erp-danger); font-weight: 600; }
td.ta-tone--overdue { background: var(--erp-attention-soft); color: var(--erp-attention-text); font-weight: 600; }
td.ta-tone--done, td.ta-tone--early { color: var(--erp-success-text); }
.ta-sheet-more td { position: sticky; left: 0; color: var(--erp-text-muted); }
</style>
