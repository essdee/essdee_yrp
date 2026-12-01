<template>
	<section class="fa-tab" aria-label="Finishing Allocation">
		<div class="fa-tab__bar">
			<div v-if="canCreate" class="fa-tab__new">
				<LinkField v-model="newUnit.unit" doctype="Supplier" label="Unit" :filters="{ is_company_location: 1 }" placeholder="Add a unit" class="fa-tab__unit-field" />
				<Button label="Add unit" icon="pi pi-plus" size="small" severity="secondary" :disabled="!newUnit.unit" :loading="newUnit.busy" @click="addUnit" />
			</div>
			<div class="fa-tab__actions">
				<label class="fa-tab__toggle"><Checkbox :model-value="layout.showCompleted" binary input-id="fa-show-completed" @update:model-value="updateLayout({ ...layout, showCompleted: $event })" /><span>Show completed ({{ completedTotal }})</span></label>
				<span v-if="viewLabel" class="fa-tab__view-chip"><i class="pi pi-filter-fill" aria-hidden="true" />{{ viewLabel }}<button type="button" @click="updateLayout({ ...layout, filters: {}, sorts: [] })">Clear all</button></span>
				<SheetColumnsPanel :columns="CHOOSABLE_COLUMNS" :layout="layout" @visible="(key, visible) => updateLayout(setVisible(layout, key, visible))" @frozen="(key, frozen) => updateLayout(setFrozen(layout, key, frozen))" @move="(key, target) => updateLayout(moveColumn(CHOOSABLE_COLUMNS, layout, key, target))" />
				<Button label="Reset layout" icon="pi pi-refresh" size="small" severity="secondary" text :disabled="!isCustomized" @click="reset" />
			</div>
		</div>
		<WorkspaceLoadError v-if="loadError" :message="loadError" :loading="loading" @retry="load" />
		<div v-else-if="loading && !units.length" class="fa-tab__empty"><i class="pi pi-spin pi-spinner" aria-hidden="true" />Loading Finishing Allocation…</div>
		<div v-else-if="!units.length" class="fa-tab__empty"><i class="pi pi-sitemap" aria-hidden="true" />No unit has a Finishing Allocation yet.</div>
		<UnitAllocationTable
			v-for="unit in units"
			:key="unit.allocation.name"
			:unit="unit"
			:can-write="canWrite"
			:drag="drag"
			:layout="layout"
			@filters="updateLayout({ ...layout, filters: $event })"
			@sorts="updateLayout({ ...layout, sorts: $event })"
			@resize="(key, width) => updateLayout(setWidth(layout, key, width))"
			@edited="queueSave(unit)"
			@reorder="(row, beforeRow) => reorder(unit, row, beforeRow)"
			@move="(target) => move(unit, target)"
			@start-date="(value) => setStartDate(unit, value)"
			@add-lots="openAddLots(unit)"
			@freeze="freeze(unit)"
			@reload="load"
		/>
		<AddLotsDialog
			v-model:visible="adding.visible"
			:unit-name="adding.unit?.allocation.unit_name || ''"
			:default-target="adding.defaultTarget"
			:busy="adding.busy"
			:error="adding.error"
			@add="addLots"
		/>
	</section>
</template>

<script setup>
import Button from "primevue/button"
import Checkbox from "primevue/checkbox"
import { useConfirm } from "primevue/useconfirm"
import { computed, onActivated, reactive, ref } from "vue"

import {
	addAllocationLots, createAllocation, freezeDispatchDates, getAllocations, moveAllocationRow, saveAllocation,
} from "../../../../api/finishingAllocation.js"
import LinkField from "../../../../components/common/LinkField.vue"
import WorkspaceLoadError from "../../../../components/common/WorkspaceLoadError.vue"
import SheetColumnsPanel from "../sheet/SheetColumnsPanel.vue"
import { completedCount, filterCount } from "../sheet/sheetFilters.js"
import { moveColumn, setFrozen, setVisible, setWidth } from "../sheet/sheetLayout.js"
import { useSheetLayout } from "../sheet/useSheetLayout.js"
import AddLotsDialog from "./AddLotsDialog.vue"
import { CHOOSABLE_COLUMNS, FINISHING_LAYOUT_KEY, isFinishingCompleted, moveRow, rowPayload } from "./finishingAllocation.js"
import UnitAllocationTable from "./UnitAllocationTable.vue"

/** Finishing Allocation tab: one card per unit; edits save after a short pause and the server returns recomputed dates. Column layout, filters, sorts and Show completed are saved per user. */
const SAVE_DELAY_MS = 600
const EDITABLE = ["lot", "quantity", "target", "accessory_details", "remarks"]
const confirm = useConfirm()
const units = ref([])
const canWrite = ref(false)
const canCreate = ref(false)
const loading = ref(false)
const loadError = ref("")
const drag = reactive({ row: "", from: "", over: "" })
const newUnit = reactive({ unit: "", busy: false })
const { layout, isCustomized, update: updateLayout, reset } = useSheetLayout(FINISHING_LAYOUT_KEY)
const completedTotal = computed(() => units.value.reduce((total, unit) => total + completedCount(unit.rows, isFinishingCompleted), 0))
const viewLabel = computed(() => {
	const count = filterCount(layout.value.filters)
	const sorts = layout.value.sorts.length
	return [count && `${count} filter${count === 1 ? "" : "s"}`, sorts && `${sorts} sort level${sorts === 1 ? "" : "s"}`].filter(Boolean).join(" · ")
})
const adding = reactive({ visible: false, unit: null, defaultTarget: 12000, busy: false, error: "" })

const toUnit = (allocation) => reactive({ allocation, rows: allocation.rows.map((row) => ({ ...row })), saving: false, version: 0, extra: {}, timer: null, inflight: null, error: "" })

async function load() {
	loading.value = true
	loadError.value = ""
	try {
		const payload = await getAllocations()
		canWrite.value = Boolean(payload?.can_write)
		canCreate.value = Boolean(payload?.can_create)
		units.value = (payload?.allocations || []).map(toUnit)
	} catch (reason) {
		loadError.value = reason?.message || "Unable to load Finishing Allocation."
	} finally {
		loading.value = false
	}
}

/** Take the server's rows; when the user edited meanwhile, keep their order and editable values and take only computed fields. */
function applyResult(unit, allocation, version) {
	unit.allocation = allocation
	unit.error = ""
	if (unit.version === version) {
		unit.rows = allocation.rows.map((row) => ({ ...row }))
		return
	}
	const server = new Map(allocation.rows.map((row) => [row.name, row]))
	unit.rows = unit.rows.map((row) => ({ ...(server.get(row.name) || row), ...pick(row) }))
}

const pick = (row) => Object.fromEntries(EDITABLE.map((field) => [field, row[field]]))

function queueSave(unit, extra = {}) {
	Object.assign(unit.extra, extra)
	unit.version += 1
	clearTimeout(unit.timer)
	unit.timer = setTimeout(() => flush(unit), SAVE_DELAY_MS)
}

async function flush(unit) {
	clearTimeout(unit.timer)
	unit.timer = null
	if (unit.saving) return
	const version = unit.version
	const extra = unit.extra
	unit.extra = {}
	unit.saving = true
	unit.inflight = saveAllocation(unit.allocation, { rows: rowPayload(unit.rows), ...extra })
		.then((allocation) => applyResult(unit, allocation, version))
		.catch((reason) => { unit.error = reason?.message || "Could not save. Reload to see the latest rows." })
		.finally(() => { unit.saving = false })
	await unit.inflight
	if (unit.version !== version && !unit.error) await flush(unit)
}

/** Finish any pending or running save before another call uses the allocation's modified stamp. */
async function settle(unit) {
	if (unit.timer) await flush(unit)
	else if (unit.saving) await unit.inflight
}

function reorder(unit, row, beforeRow) {
	unit.rows = moveRow(unit.rows, row, beforeRow)
	queueSave(unit)
}

function setStartDate(unit, value) {
	if (!value || value === unit.allocation.start_date) return
	unit.allocation.start_date = value
	queueSave(unit, { startDate: value })
}

async function move(target, { row, from, beforeRow }) {
	const source = units.value.find((unit) => unit.allocation.name === from)
	if (!source) return
	await Promise.all([settle(source), settle(target)])
	const index = beforeRow ? target.rows.findIndex((item) => item.name === beforeRow) : target.rows.length
	target.saving = source.saving = true
	try {
		const result = await moveAllocationRow(source.allocation, row, target.allocation, Math.max(index, 0))
		applyResult(source, result.source, source.version)
		applyResult(target, result.target, target.version)
	} catch (reason) {
		target.error = reason?.message || "Could not move the row."
	} finally {
		target.saving = source.saving = false
	}
}

function openAddLots(unit) {
	const last = [...unit.rows].reverse().find((row) => Number(row.target) > 0)
	Object.assign(adding, { visible: true, unit, defaultTarget: Number(last?.target) || 12000, error: "" })
}

async function addLots(rows) {
	const unit = adding.unit
	adding.busy = true
	adding.error = ""
	try {
		await settle(unit)
		applyResult(unit, await addAllocationLots(unit.allocation, rows), unit.version)
		adding.visible = false
	} catch (reason) {
		adding.error = reason?.message || "Could not add the lots."
	} finally {
		adding.busy = false
	}
}

function freeze(unit) {
	confirm.require({
		header: "Freeze dispatch dates",
		message: `Copy every Rev Dispatch date of ${unit.allocation.unit_name} into Frozen Dispatch? The slip is measured from this baseline.`,
		acceptLabel: "Freeze",
		rejectLabel: "Cancel",
		accept: async () => {
			await settle(unit)
			unit.saving = true
			try {
				applyResult(unit, await freezeDispatchDates(unit.allocation), unit.version)
			} catch (reason) {
				unit.error = reason?.message || "Could not freeze the dispatch dates."
			} finally {
				unit.saving = false
			}
		},
	})
}

async function addUnit() {
	newUnit.busy = true
	try {
		units.value.push(toUnit(await createAllocation(newUnit.unit)))
		newUnit.unit = ""
	} catch (reason) {
		loadError.value = reason?.message || "Could not add the unit."
	} finally {
		newUnit.busy = false
	}
}

onActivated(load)
defineExpose({ settle: () => Promise.all(units.value.map(settle)) })
</script>

<style scoped>
.fa-tab { display: grid; gap: var(--erp-space-4); }
.fa-tab__bar { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--erp-space-3); }
.fa-tab__new { display: flex; flex-wrap: wrap; align-items: flex-end; gap: var(--erp-space-2); }
.fa-tab__unit-field { width: 240px; }
.fa-tab__actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--erp-space-2); margin-left: auto; }
.fa-tab__toggle { display: inline-flex; align-items: center; gap: 6px; font-size: calc(var(--erp-font-size-table) * 1.1); color: var(--erp-text-secondary); cursor: pointer; }
.fa-tab__view-chip { display: inline-flex; align-items: center; gap: 6px; padding: 2px 4px 2px 10px; border: 1px solid var(--erp-accent); border-radius: var(--erp-pill-radius); background: var(--erp-accent-soft); color: var(--erp-accent-ink); font-size: calc(var(--erp-font-size-table) * 1.1); font-weight: 600; }
.fa-tab__view-chip .pi { font-size: 10px; }
.fa-tab__view-chip button { padding: 1px 8px; border: 0; background: none; color: inherit; font: inherit; text-decoration: underline; cursor: pointer; }
.fa-tab__empty { display: flex; align-items: center; justify-content: center; gap: var(--erp-space-2); min-height: 200px; border: 1px dashed var(--erp-border); border-radius: var(--erp-radius-md); color: var(--erp-text-muted); }
</style>
