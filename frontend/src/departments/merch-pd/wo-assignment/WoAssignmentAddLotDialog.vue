<template>
	<Dialog :visible="visible" modal :header="editing ? 'Edit Lot' : 'Add Lot'" class="woa-lot-dialog" :style="{ width: 'min(1100px, 96vw)' }" @update:visible="emit('update:visible', $event)">
		<div class="woa-lot-dialog__body">
			<LinkField :model-value="lot" :reset-version="resetVersion" label="Lot *" doctype="SD YRP Lot" placeholder="Search SD YRP Lot…" :allow-create="false" show-clear @select="pick($event.name)" @clear="clear" />
			<Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
			<div v-if="loading" role="status" class="woa-lot-dialog__loading"><Skeleton height="220px" /></div>
			<p v-else-if="grid && !grid.fabrics.length" class="woa-muted">{{ lot }} has nothing for {{ processName }}.</p>
			<template v-else-if="fabric">
				<div v-if="grid.fabrics.length > 1" class="woa-seg" role="tablist" aria-label="Cloth">
					<button v-for="row in grid.fabrics" :key="row.item" type="button" role="tab" :aria-selected="row.item === fabric.item" :class="{ 'is-on': row.item === fabric.item }" @click="active = row.item">{{ row.item }}<span v-if="picks[row.item]?.size" class="woa-seg__count">{{ picks[row.item].size }}</span></button>
				</div>
				<div class="woa-rate">
					<label class="woa-rate__field"><span class="erp-field-label">Rate</span><InputNumber :model-value="rates[fabric.item] ?? null" :min-fraction-digits="0" :max-fraction-digits="3" :min="0" placeholder="Rate" aria-label="Rate" @update:model-value="setRate" /></label>
					<span class="woa-muted woa-rate__hint">{{ rateHint }}</span>
				</div>
				<p v-if="!fabric.cells.some((cell) => cell.remaining > 0)" class="woa-muted">{{ fabric.item }} has no quantity left for {{ processName }}.</p>
				<div v-if="fabric.cells.some((cell) => cell.remaining > 0)" class="woa-grid-wrap">
					<table class="woa-grid" :aria-label="`${fabric.item} ${fabric.row_label} × ${fabric.col_label}`">
						<thead><tr><th class="woa-grid__rowh"><button type="button" class="woa-hbtn" @click="toggle(fabric.cells)">All</button></th><th v-for="col in fabric.cols" :key="col"><button type="button" class="woa-hbtn" @click="toggle(fabric.cells.filter((cell) => cell.col === col))">{{ col }}</button></th></tr></thead>
						<tbody>
							<tr v-for="row in fabric.rows" :key="row">
								<th class="woa-grid__rowh"><button type="button" class="woa-hbtn" @click="toggle(fabric.cells.filter((cell) => cell.row === row))">{{ row }}</button></th>
								<td v-for="col in fabric.cols" :key="col">
									<template v-for="cell in [cellAt(row, col)]" :key="col">
										<span v-if="!cell || (!cell.program && !cell.remaining)" class="woa-cell woa-cell--na" />
										<span v-else-if="cell.taken" class="woa-cell woa-cell--taken" :title="[cell.taken_by, cell.taken_supplier].filter(Boolean).join(' · ')">{{ cell.taken_kind }}</span>
										<span v-else class="woa-cell" :class="{ 'is-on': isPicked(cell) }" :title="`Remaining ${formatQuantity(cell.remaining)}`">
											<button type="button" class="woa-cb" :aria-pressed="isPicked(cell)" :aria-label="`Tick ${row} ${col}`" @click="toggle([cell])" />
											<input class="woa-qty" type="number" min="0" step="any" :value="cellValue(cell)" :aria-label="`${row} ${col} quantity`" @input="typeQuantity(cell, $event.target.value)" @focus="$event.target.select()" />
										</span>
									</template>
								</td>
							</tr>
						</tbody>
					</table>
				</div>
			</template>
			<div v-else class="woa-lot-dialog__spacer" />
		</div>
		<template #footer>
			<span class="woa-sel-sum">{{ totals.count }} cell{{ totals.count === 1 ? "" : "s" }} · {{ formatQuantity(totals.quantity, grid?.uom || uom) }}</span>
			<Button label="Cancel" severity="secondary" text @click="emit('update:visible', false)" />
			<Button label="Assign" icon="pi pi-check" :disabled="!grid || (!totals.count && !editing)" @click="assign" />
		</template>
	</Dialog>
</template>

<script setup>
import Button from "primevue/button"
import Dialog from "primevue/dialog"
import InputNumber from "primevue/inputnumber"
import Message from "primevue/message"
import Skeleton from "primevue/skeleton"
import { computed, ref, watch } from "vue"
import { getWoAssignmentLotGrid } from "../../../api/woAssignment.js"
import LinkField from "../../../components/common/LinkField.vue"
import { formatQuantity, lotRowsFromPicks, picksFromLots, ratesFromLots, selectionTotals, setCellQuantity, toggleCells } from "./woAssignmentViews.js"

const props = defineProps({
	visible: Boolean,
	processName: { type: String, default: "" },
	assignment: { type: String, default: "" },
	lots: { type: Array, default: () => [] },
	initialLot: { type: String, default: "" },
	uom: { type: String, default: "" },
	supplier: { type: String, default: "" },
	assignmentDate: { type: String, default: "" },
})
const emit = defineEmits(["update:visible", "assign"])
const lot = ref("")
const grid = ref(null)
const active = ref("")
const picks = ref({})
const rates = ref({})
const loading = ref(false)
const error = ref("")
const resetVersion = ref(0)
let sequence = 0
const fabric = computed(() => grid.value?.fabrics.find((row) => row.item === active.value) || null)
const cells = computed(() => Object.fromEntries((fabric.value?.cells || []).map((cell) => [`${cell.row}|${cell.col}`, cell])))
const totals = computed(() => selectionTotals(grid.value?.fabrics || [], picks.value))
const rateHint = computed(() => {
	if (!fabric.value) return ""
	if (!fabric.value.process_cost) return "No Process Cost yet; a rate creates one for this Lot."
	if (fabric.value.priced_by && rates.value[fabric.value.item] == null) return `${fabric.value.process_cost} is priced per ${fabric.value.priced_by}; enter a rate to set one flat rate for this Lot.`
	const changed = rates.value[fabric.value.item] != null && Number(rates.value[fabric.value.item]) !== Number(fabric.value.rate)
	return changed ? `Changed from ${fabric.value.process_cost}; a Process Cost for this Lot is created with the Work Order.` : `From ${fabric.value.process_cost}`
})
const editing = computed(() => Boolean(lot.value) && props.lots.some((row) => row.lot === lot.value))

watch(() => props.visible, (visible) => {
	if (!visible) return
	clear()
	resetVersion.value += 1
	if (props.initialLot) pick(props.initialLot)
})

function clear() { sequence += 1; lot.value = ""; grid.value = null; picks.value = {}; rates.value = {}; active.value = ""; error.value = ""; loading.value = false }
async function pick(name) {
	if (!name) return clear()
	const current = ++sequence
	lot.value = name; grid.value = null; error.value = ""; loading.value = true
	try {
		const result = await getWoAssignmentLotGrid(name, props.processName, props.assignment, props.supplier, props.assignmentDate)
		if (current !== sequence) return
		grid.value = result
		active.value = result.fabrics[0]?.item || ""
		picks.value = picksFromLots(props.lots, name)
		rates.value = ratesFromLots(props.lots, name, result.fabrics)
	} catch (reason) { if (current === sequence) error.value = reason.message }
	finally { if (current === sequence) loading.value = false }
}
const cellAt = (row, col) => cells.value[`${row}|${col}`]
const isPicked = (cell) => Boolean(picks.value[fabric.value.item]?.has(cell.key))
const cellValue = (cell) => picks.value[fabric.value.item]?.get(cell.key) ?? cell.remaining
function toggle(group) { picks.value = { ...picks.value, [fabric.value.item]: toggleCells(picks.value[fabric.value.item] || new Map(), group) } }
function typeQuantity(cell, value) { picks.value = { ...picks.value, [fabric.value.item]: setCellQuantity(picks.value[fabric.value.item] || new Map(), cell, value) } }
function setRate(value) { rates.value = { ...rates.value, [fabric.value.item]: value } }
function assign() {
	emit("assign", { lot: lot.value, lotItem: grid.value.lot_item, rows: lotRowsFromPicks(lot.value, grid.value.fabrics, picks.value, rates.value), fabrics: grid.value.fabrics })
	emit("update:visible", false)
}
</script>

<style scoped>
.woa-lot-dialog__body { display: grid; gap: 14px; min-width: 0; }
.woa-lot-dialog__body :deep(.common-field) { max-width: 420px; }
.woa-lot-dialog__spacer { height: 200px; }
.woa-muted { color: var(--erp-text-muted); }
.woa-seg { display: flex; flex-wrap: wrap; gap: 4px; padding: 3px; border-radius: var(--erp-control-radius); background: var(--erp-surface-muted); width: fit-content; max-width: 100%; }
.woa-seg button { display: inline-flex; align-items: center; gap: 6px; padding: 6px 12px; border: 0; border-radius: calc(var(--erp-control-radius) - 2px); background: none; color: var(--erp-text-secondary); font: inherit; cursor: pointer; }
.woa-seg button.is-on { background: var(--erp-surface); color: var(--erp-text); font-weight: 600; box-shadow: 0 1px 2px rgb(0 0 0 / 8%); }
.woa-seg__count { min-width: 20px; padding: 0 6px; border-radius: var(--erp-pill-radius); background: var(--erp-accent); color: #fff; font-size: 11px; text-align: center; }
.woa-grid-wrap { max-height: 56vh; overflow: auto; border: 1px solid var(--erp-border); border-radius: var(--erp-panel-radius); }
.woa-grid { border-collapse: separate; border-spacing: 0; width: max-content; min-width: 100%; }
.woa-grid th, .woa-grid td { padding: 4px; border-bottom: 1px solid var(--erp-border-subtle, var(--erp-border)); text-align: center; }
.woa-grid thead th { position: sticky; top: 0; z-index: 1; background: var(--erp-surface-soft, var(--erp-surface)); }
.woa-grid__rowh { position: sticky; left: 0; z-index: 2; background: var(--erp-surface-soft, var(--erp-surface)); text-align: left !important; }
.woa-hbtn { padding: 4px 8px; border: 0; border-radius: 6px; background: none; color: var(--erp-text-secondary); font: inherit; font-weight: 600; white-space: nowrap; cursor: pointer; }
.woa-hbtn:hover { background: var(--erp-surface-muted); }
.woa-cell { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-width: 96px; height: 32px; padding: 0 6px; border: 1px solid var(--erp-border); border-radius: 6px; background: var(--erp-surface); color: var(--erp-text); font: inherit; font-variant-numeric: tabular-nums; }
.woa-qty { width: 64px; border: 0; background: none; color: inherit; font: inherit; text-align: right; font-variant-numeric: tabular-nums; }
.woa-qty:focus { outline: 1px solid var(--erp-accent); border-radius: 4px; }
.woa-cell:not(.is-on) .woa-qty { color: var(--erp-text-muted); }
.woa-rate { display: flex; align-items: end; gap: 12px; flex-wrap: wrap; }
.woa-rate__field { display: grid; gap: 6px; max-width: 200px; }
.woa-rate__hint { font-size: var(--erp-font-size-caption); padding-bottom: 8px; }
.woa-cell.is-on { border-color: var(--erp-accent-border, var(--erp-accent)); background: var(--erp-accent-soft); color: var(--erp-accent-ink, var(--erp-accent)); font-weight: 600; }
.woa-cell--na { border-style: dashed; background: none; cursor: default; }
.woa-cell--taken { background: var(--erp-surface-muted); color: var(--erp-text-subtle, var(--erp-text-muted)); cursor: not-allowed; font-size: var(--erp-font-size-caption); }
.woa-cb { flex: none; width: 14px; height: 14px; padding: 0; border: 1.5px solid var(--erp-border-strong); border-radius: 3px; background: none; cursor: pointer; }
.woa-cell.is-on .woa-cb { border-color: var(--erp-accent); background: var(--erp-accent); }
.woa-sel-sum { margin-right: auto; color: var(--erp-text-muted); }
</style>
