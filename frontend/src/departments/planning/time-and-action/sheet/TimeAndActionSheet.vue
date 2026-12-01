<template>
	<DepartmentPage title="Time and Action" back-to="/planning" back-label="Planning" flat full-width inline-navigation>
		<Tabs :value="tab" class="ta-page-tabs erp-tabs" @update:value="setTab">
			<TabList><Tab value="sheet">Sheet</Tab><Tab value="finishing-allocation">Finishing Allocation</Tab><Tab value="leave-allocation">Leave Allocation</Tab></TabList>
		</Tabs>
		<KeepAlive>
			<FinishingAllocationTab v-if="tab === 'finishing-allocation'" ref="activeTab" />
			<LeaveAllocationTab v-else-if="tab === 'leave-allocation'" ref="activeTab" />
		</KeepAlive>
		<section v-show="tab === 'sheet'" class="ta-sheet erp-workspace" aria-label="Time and Action sheet">
			<div class="ta-sheet__toolbar">
				<div class="ta-sheet__filters">
					<LinkMultiSelectField v-model="filters.masters" doctype="SD YRP Action Master" label="Action Master" placeholder="All Action Masters" />
					<LinkField v-model="filters.season" doctype="SD YRP Product Season" label="Season" placeholder="All seasons" :show-open-button="false" show-clear />
					<label class="common-field">
						<span class="common-field__label erp-field-label">Lot, Style or T&A</span>
						<InputText v-model="search" placeholder="Search" />
					</label>
					<MultiSelectField v-model="stages" :options="stageOptions" option-label="label" option-value="value" label="Status" placeholder="All statuses" display="comma" :max-selected-labels="1" selected-items-label="{0} statuses" />
					<label class="common-field">
						<span class="common-field__label erp-field-label">T&A State</span>
						<Select v-model="filters.status" :options="STATE_OPTIONS" option-label="label" option-value="value" />
					</label>
				</div>
				<div class="ta-sheet__actions">
					<span v-if="autosaveLabel" class="ta-autosave" :class="`ta-autosave--${autosaveTone}`" role="status" aria-live="polite"><i :class="autosaveIcon" aria-hidden="true" />{{ autosaveLabel }}</span>
					<label class="ta-sheet__toggle"><Checkbox :model-value="layout.showCompleted" binary input-id="ta-show-completed" @update:model-value="updateLayout({ ...layout, showCompleted: $event })" /><span>Show completed ({{ completedTotal }})</span></label>
					<span v-if="viewLabel" class="ta-sheet__view-chip"><i class="pi pi-filter-fill" aria-hidden="true" />{{ viewLabel }}<button type="button" class="ta-sheet__clear-view" @click="clearView">Clear all</button></span>
					<span class="ta-sheet__count" aria-live="polite">{{ countLabel }}</span>
					<SheetColumnsPanel :columns="columns" :layout="layout" @visible="setColumnVisible" @frozen="setColumnFrozen" @move="move" />
					<Button label="Reset layout" icon="pi pi-refresh" size="small" severity="secondary" text :disabled="!isCustomized" @click="reset" />
				</div>
			</div>
			<Message v-if="autosaveError" severity="error" :closable="false" role="alert">{{ autosaveError }}</Message>
			<WorkspaceLoadError v-if="loadError" :message="loadError" :loading="loading" @retry="load" />
			<div v-else-if="loading && !rows.length" class="ta-sheet__empty"><i class="pi pi-spin pi-spinner" aria-hidden="true" />Loading Time and Actions…</div>
			<div v-else-if="!rows.length" class="ta-sheet__empty"><i class="pi pi-calendar-clock" aria-hidden="true" />No Time and Action matches these filters.</div>
			<SheetGrid
				v-else
				:columns="arranged"
				:rows="displayed"
				:today="today"
				:can-edit="canEditCutting"
				:save-state="saveState"
				:filters="layout.filters"
				:sorts="layout.sorts"
				@move="move"
				@resize="resizeColumn"
				@open="openUpdate"
				@edit="editCutting"
				@column-menu="(target, column) => columnMenu.open(target, column)"
				@settle="refreshWhenIdle"
			/>
			<ColumnMenu ref="columnMenu" :columns="columns" :rows="baseRows" :filters="layout.filters" :sorts="layout.sorts" :accessor="sheetAccessor" @filters="setFilters" @sorts="setSorts" />
		</section>
		<TimeAndActionUpdateDialog v-model:visible="update.visible" :lot="update.lot" :ta="update.ta" @changed="load" />
	</DepartmentPage>
</template>

<script setup>
import Button from "primevue/button"
import Checkbox from "primevue/checkbox"
import InputText from "primevue/inputtext"
import Message from "primevue/message"
import Select from "primevue/select"
import Tab from "primevue/tab"
import TabList from "primevue/tablist"
import Tabs from "primevue/tabs"
import { computed, reactive, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"

import FinishingAllocationTab from "../finishing-allocation/FinishingAllocationTab.vue"
import LeaveAllocationTab from "../leave-allocation/LeaveAllocationTab.vue"

import { saveCuttingAllocation } from "../../../../api/cuttingAllocation.js"
import { getTimeAndActionSheet } from "../../../../api/timeAndAction.js"
import DepartmentPage from "../../../../components/DepartmentPage.vue"
import LinkField from "../../../../components/common/LinkField.vue"
import LinkMultiSelectField from "../../../../components/common/LinkMultiSelectField.vue"
import MultiSelectField from "../../../../components/common/MultiSelectField.vue"
import WorkspaceLoadError from "../../../../components/common/WorkspaceLoadError.vue"
import { createAutosave, cuttingSaveField, mergeCuttingRows, savingLabel } from "../cutting-allocation/cuttingAllocation.js"
import ColumnMenu from "./ColumnMenu.vue"
import { getSheetColumns, sheetAccessor } from "./sheetColumns.js"
import { columnValues, completedCount, filterCount, hideCompleted } from "./sheetFilters.js"
import { arrangeColumns, moveColumn, setFrozen, setVisible, setWidth } from "./sheetLayout.js"
import SheetColumnsPanel from "./SheetColumnsPanel.vue"
import SheetGrid from "./SheetGrid.vue"
import TimeAndActionUpdateDialog from "./TimeAndActionUpdateDialog.vue"
import { useColumnView } from "./useColumnView.js"
import { useSheetLayout } from "./useSheetLayout.js"

/** T&A sheet like the delivery plan Excel: one row per T&A, planned and actual dates per action (entered in the update pop-up) and the cutting allocation, autosaved in place. */
const STATE_OPTIONS = [
	{ label: "In Progress", value: "In Progress" },
	{ label: "Completed", value: "Completed" },
	{ label: "Frozen", value: "Frozen" },
	{ label: "All", value: "" },
]
const filters = reactive({ masters: [], season: "", search: "", status: "In Progress" })
const search = ref("")
const steps = ref([])
const rows = ref([])
const canEditCutting = ref(false)
const saveState = reactive({})
const autosaveError = ref("")
const autosave = createAutosave({
	save: saveCuttingAllocation,
	state: saveState,
	onSaved: (payload, name) => {
		mergeCuttingRows(rows.value, payload?.rows)
		refreshWhenIdle()
		if (autosaveError.value.startsWith(`${name}:`)) autosaveError.value = ""
	},
	onError: (name, reason) => { autosaveError.value = `${name}: ${reason?.message || "Could not save the cutting allocation."}` },
})
const autosaveLabel = computed(() => savingLabel(saveState))
const autosaveTone = computed(() => ({ "Not saved": "error", "Saving…": "saving" })[autosaveLabel.value] || "saved")
const autosaveIcon = computed(() => ({ error: "pi pi-exclamation-circle", saving: "pi pi-spin pi-spinner" })[autosaveTone.value] || "pi pi-check")
const loading = ref(false)
const loadError = ref("")
const today = new Date().toLocaleDateString("en-CA")
const { layout, isCustomized, update: updateLayout, reset } = useSheetLayout()
const update = reactive({ visible: false, lot: "", ta: "" })
const route = useRoute()
const router = useRouter()
const tab = computed(() => (["finishing-allocation", "leave-allocation"].includes(route.query.tab) ? route.query.tab : "sheet"))
const activeTab = ref(null)

/** Saves the open tab's pending edits first, so the next tab reloads with them (leave days move the Sheet and Finishing dates). */
async function setTab(value) {
	await (tab.value === "sheet" ? autosave.settle() : activeTab.value?.settle())
	router.replace({ query: { ...route.query, tab: value === "sheet" ? undefined : value } })
}
const columns = computed(() => getSheetColumns(steps.value))
const arranged = computed(() => arrangeColumns(columns.value, layout.value))
const showCompleted = computed(() => layout.value.showCompleted)
const stages = ref([])
const liveRows = computed(() => hideCompleted(rows.value, showCompleted.value))
const stageOptions = computed(() => columnValues({ key: "stage" }, liveRows.value).filter(Boolean).map((stage) => ({ label: stage, value: stage })))
const baseRows = computed(() => (stages.value.length ? liveRows.value.filter((row) => stages.value.includes(row.stage)) : liveRows.value))
const completedTotal = computed(() => completedCount(rows.value))
const { displayed, refresh: refreshView } = useColumnView({
	columns, rows: baseRows, filters: () => layout.value.filters, sorts: () => layout.value.sorts, accessor: sheetAccessor,
})
const columnMenu = ref(null)
const plural = (count, word) => `${count} ${word}${count === 1 ? "" : "s"}`
const countLabel = computed(() => {
	if (loading.value) return "Loading…"
	const total = plural(rows.value.length, "T&A")
	return displayed.value.length === rows.value.length ? total : `${displayed.value.length} of ${total}`
})
const viewLabel = computed(() => {
	const filters = filterCount(layout.value.filters)
	const sorts = layout.value.sorts.length
	return [filters && plural(filters, "filter"), sorts && plural(sorts, "sort level")].filter(Boolean).join(" · ")
})
let editedSinceRefresh = false
let sequence = 0
let searchTimer = null

async function load() {
	const current = ++sequence
	loading.value = true
	loadError.value = ""
	try {
		const payload = await getTimeAndActionSheet(filters)
		if (current !== sequence) return
		steps.value = payload?.steps || []
		rows.value = payload?.rows || []
		canEditCutting.value = Boolean(payload?.can_edit_cutting)
	} catch (reason) {
		if (current === sequence) loadError.value = reason?.message || "Unable to load Time and Actions."
	} finally {
		if (current === sequence) loading.value = false
	}
}

const move = (key, targetKey) => updateLayout(moveColumn(columns.value, layout.value, key, targetKey))
const setColumnVisible = (key, visible) => updateLayout(setVisible(layout.value, key, visible))
const setColumnFrozen = (key, frozen) => updateLayout(setFrozen(layout.value, key, frozen))
const resizeColumn = (key, width) => updateLayout(setWidth(layout.value, key, width))
const setFilters = (next) => updateLayout({ ...layout.value, filters: next })
const setSorts = (next) => updateLayout({ ...layout.value, sorts: next })
const clearView = () => updateLayout({ ...layout.value, filters: {}, sorts: [] })
function editCutting(row, column, value) {
	row[column.key] = value
	editedSinceRefresh = true
	autosave.queue(row.name, cuttingSaveField(column), value)
}

/** Re-apply the filters and sorts after an edit, once no grid input has focus, so rows never move mid-typing. */
function refreshWhenIdle() {
	setTimeout(() => {
		if (!editedSinceRefresh || document.activeElement?.closest?.(".ta-sheet-table tbody")) return
		editedSinceRefresh = false
		refreshView()
	})
}
const openUpdate = (target) => Object.assign(update, target, { visible: true })

watch(search, (value) => {
	clearTimeout(searchTimer)
	searchTimer = setTimeout(() => { filters.search = value.trim() }, 300)
})
watch(() => [filters.masters, filters.season, filters.search, filters.status], load, { deep: true, immediate: true })
watch(tab, (next, previous) => { if (next === "sheet" && previous !== "sheet") load() })
</script>

<style scoped>
.ta-sheet { display: grid; grid-template-columns: minmax(0, 1fr); gap: var(--erp-space-3); min-width: 0; }
.ta-sheet__toolbar { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--erp-space-3); min-width: 0; }
.ta-page-tabs { margin-bottom: var(--erp-space-4); }
.ta-sheet__filters { display: grid; grid-template-columns: minmax(220px, 320px) repeat(3, minmax(160px, 200px)) minmax(130px, 150px); align-items: end; gap: var(--erp-space-3); max-width: 100%; min-width: 0; }
.ta-sheet__filters > * { min-width: 0; }
.ta-sheet__filters > .common-field { display: grid; gap: 6px; }
.ta-sheet__filters :deep(:is(.p-inputtext, .p-select, .p-multiselect)) { width: 100%; min-width: 0; }
.ta-sheet__actions { display: flex; flex: 1 1 auto; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: var(--erp-space-2); min-width: 0; max-width: 100%; }
.ta-autosave { display: inline-flex; align-items: center; gap: 6px; font-size: var(--erp-font-size-table); color: var(--erp-text-muted); }
.ta-autosave--saved { color: var(--erp-success-text); }
.ta-autosave--error { color: var(--erp-danger); font-weight: 600; }
.ta-sheet__toggle { display: inline-flex; align-items: center; gap: 6px; font-size: calc(var(--erp-font-size-table) * 1.1); color: var(--erp-text-secondary); cursor: pointer; }
.ta-sheet__view-chip { display: inline-flex; align-items: center; gap: 6px; padding: 2px 4px 2px 10px; border: 1px solid var(--erp-accent); border-radius: var(--erp-pill-radius); background: var(--erp-accent-soft); color: var(--erp-accent-ink); font-size: calc(var(--erp-font-size-table) * 1.1); font-weight: 600; white-space: nowrap; max-width: 100%; min-width: 0; }
.ta-sheet__view-chip .pi { flex: none; font-size: 10px; }
.ta-sheet__clear-view { flex: none; padding: 1px 8px; border: 0; border-radius: var(--erp-pill-radius); background: none; color: inherit; font: inherit; text-decoration: underline; cursor: pointer; }
.ta-sheet__clear-view:hover { background: var(--erp-surface); }
.ta-sheet__count { white-space: nowrap; color: var(--erp-text-muted); font-size: var(--erp-font-size-table); font-variant-numeric: tabular-nums; }
.ta-sheet__empty { display: flex; align-items: center; justify-content: center; gap: var(--erp-space-2); min-height: 240px; border: 1px dashed var(--erp-border); border-radius: var(--erp-radius-md); color: var(--erp-text-muted); }
@media (max-width: 1000px) {
	.ta-sheet__filters { grid-template-columns: repeat(3, minmax(0, 1fr)); width: 100%; }
}
@media (max-width: 900px) {
	.ta-sheet__filters { grid-template-columns: 1fr 1fr; width: 100%; }
}
@media (max-width: 560px) {
	.ta-sheet__filters { grid-template-columns: 1fr; }
}
</style>
