<template>
	<DepartmentPage title="Time and Action" back-to="/planning" back-label="Planning" flat full-width inline-navigation>
		<section class="ta-sheet erp-workspace" aria-label="Time and Action sheet">
			<div class="ta-sheet__toolbar">
				<div class="ta-sheet__filters">
					<LinkMultiSelectField v-model="filters.masters" doctype="SD YRP Action Master" label="Action Master" placeholder="All Action Masters" />
					<LinkField v-model="filters.season" doctype="SD YRP Product Season" label="Season" placeholder="All seasons" :show-open-button="false" show-clear />
					<label class="common-field">
						<span class="common-field__label erp-field-label">Lot, Style or T&A</span>
						<InputText v-model="search" size="small" placeholder="Search" />
					</label>
					<label class="common-field">
						<span class="common-field__label erp-field-label">Status</span>
						<Select v-model="filters.status" :options="STATUS_OPTIONS" option-label="label" option-value="value" size="small" />
					</label>
				</div>
				<div class="ta-sheet__actions">
					<span class="ta-sheet__count" aria-live="polite">{{ countLabel }}</span>
					<SheetColumnsPanel :columns="columns" :layout="layout" @visible="setColumnVisible" @frozen="setColumnFrozen" @move="move" />
					<Button label="Reset layout" icon="pi pi-refresh" size="small" severity="secondary" text :disabled="!isCustomized" @click="reset" />
				</div>
			</div>
			<WorkspaceLoadError v-if="loadError" :message="loadError" :loading="loading" @retry="load" />
			<div v-else-if="loading && !rows.length" class="ta-sheet__empty"><i class="pi pi-spin pi-spinner" aria-hidden="true" />Loading Time and Actions…</div>
			<div v-else-if="!rows.length" class="ta-sheet__empty"><i class="pi pi-calendar-clock" aria-hidden="true" />No Time and Action matches these filters.</div>
			<SheetGrid v-else :columns="arranged" :rows="rows" :today="today" @move="move" />
		</section>
	</DepartmentPage>
</template>

<script setup>
import Button from "primevue/button"
import InputText from "primevue/inputtext"
import Select from "primevue/select"
import { computed, reactive, ref, watch } from "vue"

import { getTimeAndActionSheet } from "../../../../api/timeAndAction.js"
import DepartmentPage from "../../../../components/DepartmentPage.vue"
import LinkField from "../../../../components/common/LinkField.vue"
import LinkMultiSelectField from "../../../../components/common/LinkMultiSelectField.vue"
import WorkspaceLoadError from "../../../../components/common/WorkspaceLoadError.vue"
import { getSheetColumns } from "./sheetColumns.js"
import { arrangeColumns, moveColumn, setFrozen, setVisible } from "./sheetLayout.js"
import SheetColumnsPanel from "./SheetColumnsPanel.vue"
import SheetGrid from "./SheetGrid.vue"
import { useSheetLayout } from "./useSheetLayout.js"

/** View-only T&A sheet like the delivery plan Excel: one row per T&A, planned and actual dates per action. */
const STATUS_OPTIONS = [
	{ label: "In Progress", value: "In Progress" },
	{ label: "Completed", value: "Completed" },
	{ label: "Frozen", value: "Frozen" },
	{ label: "All", value: "" },
]
const filters = reactive({ masters: [], season: "", search: "", status: "In Progress" })
const search = ref("")
const steps = ref([])
const rows = ref([])
const loading = ref(false)
const loadError = ref("")
const today = new Date().toLocaleDateString("en-CA")
const { layout, isCustomized, update, reset } = useSheetLayout()
const columns = computed(() => getSheetColumns(steps.value))
const arranged = computed(() => arrangeColumns(columns.value, layout.value))
const countLabel = computed(() => (loading.value ? "Loading…" : `${rows.value.length} ${rows.value.length === 1 ? "T&A" : "T&As"}`))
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
	} catch (reason) {
		if (current === sequence) loadError.value = reason?.message || "Unable to load Time and Actions."
	} finally {
		if (current === sequence) loading.value = false
	}
}

const move = (key, targetKey) => update(moveColumn(columns.value, layout.value, key, targetKey))
const setColumnVisible = (key, visible) => update(setVisible(layout.value, key, visible))
const setColumnFrozen = (key, frozen) => update(setFrozen(layout.value, key, frozen))

watch(search, (value) => {
	clearTimeout(searchTimer)
	searchTimer = setTimeout(() => { filters.search = value.trim() }, 300)
})
watch(() => [filters.masters, filters.season, filters.search, filters.status], load, { deep: true, immediate: true })
</script>

<style scoped>
.ta-sheet { display: grid; gap: var(--erp-space-3); }
.ta-sheet__toolbar { display: flex; flex-wrap: wrap; align-items: flex-end; justify-content: space-between; gap: var(--erp-space-3); }
.ta-sheet__filters { display: grid; grid-template-columns: minmax(220px, 320px) repeat(3, minmax(160px, 200px)); align-items: end; gap: var(--erp-space-3); }
.ta-sheet__actions { display: flex; align-items: center; gap: var(--erp-space-2); }
.ta-sheet__count { color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); font-variant-numeric: tabular-nums; }
.ta-sheet__empty { display: flex; align-items: center; justify-content: center; gap: var(--erp-space-2); min-height: 240px; border: 1px dashed var(--erp-border); border-radius: var(--erp-radius-md); color: var(--erp-text-muted); }
@media (max-width: 900px) {
	.ta-sheet__filters { grid-template-columns: 1fr 1fr; width: 100%; }
}
@media (max-width: 560px) {
	.ta-sheet__filters { grid-template-columns: 1fr; }
}
</style>
