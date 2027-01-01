<template>
	<DepartmentPage :title="pageTitle" :back-to="backTo" :back-label="backLabel" :show-title="false" flat full-width inline-navigation>
		<WorkspaceLoadError
			v-if="loadError"
			:message="loadError"
			:loading="initialLoading"
			@retry="init"
		/>
		<WorkspaceLoadError
			v-else-if="!initialLoading && !canReadEntries"
			:title="`${pageTitle} unavailable`"
			:message="`You do not have permission to view ${pageTitle}.`"
			:retryable="false"
		/>
		<div v-else class="we-dc-list erp-workspace">
			<ListView
				ref="listViewRef"
				:can-read="!initialLoading && canReadEntries"
				doctype="SD YRP Work Entry"
				:title="pageTitle"
				name-column-label="Entry"
				row-mark="WE"
				:search-placeholder="`Search ${pageTitle}…`"
				:filters="baseFilters"
				:excluded-filter-fields="excludedFilterFields"
				:quick-filter-fields="quickFilterFields"
				:quick-filter-search-handlers="quickFilterSearchHandlers"
				:search-resolver="resolveSearch"
				:default-columns="defaultColumns"
				:extra-fields="extraFields"
				:extra-columns="extraColumns"
				:column-labels="columnLabels"
				:custom-bulk-actions="customBulkActions"
				default-order-by="date desc"
				min-table-width="960px"
				viewport-bounded
				clickable
				@row-click="openEntry"
				@loaded="onLoaded"
			>
				<template #toolbar-actions>
					<Button
						v-if="canCreateEntries"
						label="New Entry"
						icon="pi pi-plus"
						class="list-primary-action"
						@click="onNewEntry"
					/>
				</template>

				<template #cell-employee="{ row }">
					<div
						v-if="row.employee"
						class="we-emp-inline we-click-filter"
						:title="[entryWhoLabel(row), row.employee].filter(Boolean).join(' · ')"
						@click.stop="filterByParent('employee', row.employee)"
					>
						<span class="we-emp-name">{{ entryWhoLabel(row) }}</span>
						<span v-if="row.employee_name && row.employee_name !== row.employee" class="we-emp-id">{{ row.employee }}</span>
					</div>
					<span v-else class="we-muted">{{ entryWhoLabel(row) }}</span>
				</template>

				<template #cell-total_qty="{ row }">
					<span class="we-qty-inline" :title="entryQtyDisplay(row)">{{ entryQtyDisplay(row) }}</span>
				</template>

				<template #cell-total_amount="{ row }">
					<strong class="we-amount-value">{{ formatCurrency(row.total_amount) }}</strong>
				</template>

				<template #cell-lots="{ row }">
					<span v-if="rowLots(row.name).length" class="we-click-list we-click-list--lot" :title="rowLots(row.name).join(', ')">
						<template v-for="(lot, index) in rowLots(row.name).slice(0, 1)" :key="lot">
							<span v-if="index > 0" class="we-click-sep">, </span>
							<span
								class="we-click-filter we-click-filter--lot"
								@click.stop="filterByDetail('lot', lot)"
							>
								{{ lot }}
							</span>
						</template>
						<span v-if="rowLots(row.name).length > 1" class="we-click-more">+{{ rowLots(row.name).length - 1 }}</span>
					</span>
					<span v-else class="we-muted">—</span>
				</template>

				<template #cell-items="{ row }">
					<span v-if="rowItems(row.name).length" class="we-click-list we-click-list--item" :title="rowItems(row.name).map((i) => i.item_name).join(', ')">
						<template v-for="(entry, index) in rowItems(row.name).slice(0, 1)" :key="entry.item">
							<span v-if="index > 0" class="we-click-sep">, </span>
							<span
								class="we-click-filter"
								@click.stop="filterByDetail('item', entry.item)"
							>
								{{ entry.item_name }}
							</span>
						</template>
						<span v-if="rowItems(row.name).length > 1" class="we-click-more">+{{ rowItems(row.name).length - 1 }}</span>
					</span>
					<span v-else class="we-muted">—</span>
				</template>

				<template #cell-operations="{ row }">
					<span v-if="rowOperations(row.name).length" class="we-click-list we-click-list--op" :title="rowOperations(row.name).join(', ')">
						<template v-for="(op, index) in rowOperations(row.name)" :key="op">
							<span v-if="index > 0" class="we-click-sep">, </span>
							<span
								class="we-click-filter"
								@click.stop="filterByDetail('operation', op)"
							>
								{{ op }}
							</span>
						</template>
					</span>
					<span v-else class="we-muted">{{ isCuttingScope ? "Cutting" : "—" }}</span>
				</template>
			</ListView>
		</div>

		<WorkEntryPrintDialog
			v-model:visible="printVisible"
			:entries="printEntries"
			:loading="printLoading"
		/>
	</DepartmentPage>
</template>

<script setup>
import "./workEntry.css"

import Button from "primevue/button"
import { useToast } from "primevue/usetoast"
import { computed, onMounted, ref } from "vue"
import { useRoute, useRouter } from "vue-router"

import DepartmentPage from "../../components/DepartmentPage.vue"
import ListView from "../../components/common/ListView.vue"
import WorkspaceLoadError from "../../components/common/WorkspaceLoadError.vue"
import { openListDocument } from "../../router/listDocumentNavigation.js"
import WorkEntryPrintDialog from "./WorkEntryPrintDialog.vue"
import {
	getPrintEntries,
	getWorkEntryContext,
	getWorkEntryListSummaries,
	searchWorkEntryNames,
	searchWorkEntryReportEmployees,
} from "./workEntryApi.js"
import {
	formatCurrency,
	formatQty,
	saveWorkEntryNavSequence,
} from "./workEntryUtils.js"

const DETAIL_DOCTYPE = "SD YRP Work Entry Detail"

const props = defineProps({
	departmentScope: { type: String, default: "finishing" },
})

const router = useRouter()
const route = useRoute()
const toast = useToast()

const listViewRef = ref(null)
const initialLoading = ref(true)
const loadError = ref("")
const context = ref({})
const summariesByName = ref({})
const loadedNames = ref([])

const printVisible = ref(false)
const printLoading = ref(false)
const printEntries = ref([])

let summarySeq = 0

const isCuttingScope = computed(() => props.departmentScope === "cutting")
const pageTitle = computed(() => (isCuttingScope.value ? "Cutting Work Entry" : "Finishing Work Entry"))
const backTo = computed(() => (isCuttingScope.value ? "/cutting" : "/finishing"))
const backLabel = computed(() => (isCuttingScope.value ? "Cutting" : "Finishing"))
const newRouteName = computed(() => (isCuttingScope.value ? "cutting-work-entry-new" : "finishing-work-entry-new"))
const docRouteName = computed(() => (isCuttingScope.value ? "cutting-work-entry-doc" : "finishing-work-entry-doc"))

const canReadEntries = computed(() => Boolean(context.value?.can_read_entries ?? true))
const canCreateEntries = computed(() => Boolean(context.value?.can_create_entries ?? true))

const baseFilters = computed(() => [["entry_type", "=", isCuttingScope.value ? "Cutting" : "Manual"]])
const excludedFilterFields = ["entry_type"]
const quickFilterFields = ["date", "employee", "unit"]
const quickFilterSearchHandlers = {
	employee: (txt = "") => searchWorkEntryReportEmployees(txt, props.departmentScope, 25),
}
const defaultColumns = ["date", "employee", "total_qty", "total_amount", "status"]
const extraFields = ["employee_name", "entry_type", "unit", "advance"]
const extraColumns = computed(() => (
	isCuttingScope.value
		? [
			{ fieldname: "lots", label: "Lot" },
			{ fieldname: "items", label: "Item" },
		]
		: [
			{ fieldname: "lots", label: "Lot" },
			{ fieldname: "items", label: "Item" },
			{ fieldname: "operations", label: "Operation" },
		]
))
const columnLabels = {
	total_qty: "Qty",
	total_amount: "Value",
}

const customBulkActions = computed(() => [
	{
		action: "print",
		label: "Print",
		icon: "pi pi-print",
		severity: "primary",
		done: "prepared for print",
		run: async (selected) => {
			const ids = selected.map((row) => row.name).filter(Boolean)
			if (!ids.length) return { done: [], failed: [] }
			await openBulkPrint(ids)
			return { done: ids, failed: [], notice: "" }
		},
	},
])

function rowSummary(name) {
	return summariesByName.value[name] || null
}

function rowLots(name) {
	return rowSummary(name)?.lots || []
}

function rowItems(name) {
	return rowSummary(name)?.items || []
}

function rowOperations(name) {
	return rowSummary(name)?.operations || []
}

function entryWhoLabel(row) {
	if (row?.employee_name) return row.employee_name
	if (row?.employee) return row.employee
	if (row?.entry_type === "Cutting") return "Multiple cutters"
	return "—"
}

function entryQtyDisplay(row) {
	const summary = rowSummary(row?.name)
	if (summary?.qty_by_uom && summary.qty_by_uom !== "0") return summary.qty_by_uom
	return formatQty(row?.total_qty)
}

async function resolveSearch(query) {
	const names = await searchWorkEntryNames(query, props.departmentScope)
	return names.length ? [["name", "in", names]] : [["name", "=", "__no_match__"]]
}

function filterByParent(fieldname, value) {
	if (!value) return
	listViewRef.value?.applyFieldFilter?.(fieldname, value)
}

function filterByDetail(fieldname, value) {
	if (!value) return
	listViewRef.value?.applyFieldFilter?.(fieldname, value, { doctype: DETAIL_DOCTYPE })
}

async function onLoaded({ rows = [] } = {}) {
	const seq = ++summarySeq
	const names = rows.map((row) => row.name).filter(Boolean)
	loadedNames.value = names
	if (!names.length) {
		summariesByName.value = {}
		return
	}
	try {
		const res = await getWorkEntryListSummaries(names, props.departmentScope)
		if (seq === summarySeq) summariesByName.value = res && typeof res === "object" ? res : {}
	} catch {
		if (seq === summarySeq) summariesByName.value = {}
	}
}

function openEntry(row, snapshot) {
	if (!row?.name) return
	saveWorkEntryNavSequence(loadedNames.value)
	return openListDocument(router, row, snapshot, {
		routeName: docRouteName.value,
		paramName: "entryId",
	})
}

function onNewEntry() {
	router.push({ name: newRouteName.value })
}

async function openBulkPrint(ids) {
	printVisible.value = true
	printLoading.value = true
	printEntries.value = []
	try {
		const res = await getPrintEntries(ids, props.departmentScope)
		printEntries.value = Array.isArray(res) ? res : Array.isArray(res?.entries) ? res.entries : []
	} catch (err) {
		printVisible.value = false
		toast.add({
			severity: "error",
			summary: "Print failed",
			detail: err?.message || "Unable to load selected entries for print.",
			life: 4000,
		})
	} finally {
		printLoading.value = false
	}
}

function showRouteNotice() {
	const submitted = Number(route.query?.submitted || 0)
	const saved = route.query?.saved
	if (submitted > 0) {
		toast.add({
			severity: "success",
			summary: `${submitted} work ${submitted === 1 ? "entry" : "entries"} submitted`,
			life: 3200,
		})
		router.replace({ query: {} })
	} else if (saved) {
		toast.add({
			severity: "success",
			summary: `Work Entry ${saved} saved`,
			life: 2800,
		})
		router.replace({ query: {} })
	}
}

async function init() {
	initialLoading.value = true
	loadError.value = ""
	try {
		context.value = (await getWorkEntryContext(props.departmentScope)) || {}
	} catch (err) {
		loadError.value = err?.message || `Unable to load ${pageTitle.value}.`
	} finally {
		initialLoading.value = false
	}
}

onMounted(async () => {
	showRouteNotice()
	await init()
})
</script>

<style scoped>
.we-dc-list {
	padding-top: 0;
}

.we-dc-list :deep(.p-datatable-thead > tr > th) {
	white-space: nowrap;
	padding-inline: 9px;
}

.we-dc-list :deep(.p-datatable-tbody > tr > td) {
	padding-inline: 9px;
}

.we-dc-list :deep(.p-datatable-thead > tr > th.list-number-column),
.we-dc-list :deep(.p-datatable-tbody > tr > td.list-number-column) {
	padding-right: 14px;
}

.we-dc-list :deep(.p-datatable-column-header-content) {
	flex-wrap: nowrap;
	white-space: nowrap;
}

.we-emp-inline {
	display: inline-flex;
	align-items: baseline;
	gap: 6px;
	max-width: 155px;
	overflow: hidden;
	vertical-align: bottom;
}

.we-emp-name {
	min-width: 0;
	overflow: hidden;
	color: var(--erp-text-secondary);
	font-weight: 500;
	text-overflow: ellipsis;
	white-space: nowrap;
}

.we-emp-id {
	flex: 0 0 auto;
	color: var(--erp-text-muted);
	font-family: var(--erp-font-family-mono);
	font-size: var(--erp-font-size-min);
}

.we-qty-inline {
	display: inline-block;
	max-width: 105px;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	vertical-align: bottom;
}

.we-amount-value {
	color: var(--erp-text);
	font-weight: 600;
	font-variant-numeric: tabular-nums;
	white-space: nowrap;
}

.we-muted {
	color: var(--erp-text-muted);
}

.we-click-list {
	display: inline-flex;
	flex-wrap: nowrap;
	align-items: center;
	max-width: 175px;
	overflow: hidden;
	white-space: nowrap;
	vertical-align: bottom;
}

.we-click-list--lot {
	max-width: 145px;
}

.we-click-list--item {
	max-width: 150px;
}

.we-click-list--op {
	max-width: 85px;
}

.we-click-filter {
	min-width: 0;
	overflow: hidden;
	text-overflow: ellipsis;
	white-space: nowrap;
	cursor: pointer;
	border-radius: 4px;
	text-decoration-color: transparent;
	transition: color .12s ease, text-decoration-color .12s ease;
}

.we-click-filter:hover {
	color: var(--erp-accent-ink);
	text-decoration: underline dotted;
	text-decoration-color: currentColor;
	text-underline-offset: 3px;
}

.we-click-filter--lot {
	color: var(--erp-accent-ink);
	font-weight: 500;
}

.we-click-sep {
	flex: 0 0 auto;
	color: var(--erp-text-muted);
}

.we-click-more {
	flex: 0 0 auto;
	margin-left: 4px;
	color: var(--erp-text-muted);
	font-size: var(--erp-font-size-min);
}
</style>
