<template>
	<DepartmentPage title="Work Order Assignments" :back-to="routes.departmentPath" :back-label="routes.department" :show-title="false" flat full-width inline-navigation>
		<WorkspaceLoadError v-if="error" :message="error" :loading="loading" @retry="load" />
		<Message v-else-if="!loading && !capabilities.can_read" severity="warn" :closable="false">You do not have permission to view Work Order Assignments.</Message>
		<section v-else class="woa-list">
			<header class="woa-list__head">
				<div class="woa-list__title"><InlinePageNavigation title-target="woa-list-title" /><h1 id="woa-list-title" class="erp-doc-title">Work Order Assignments</h1></div>
				<Button v-if="capabilities.can_create" label="New Assignment" icon="pi pi-plus" @click="router.push({ name: routes.new })" />
			</header>
			<div class="woa-tabs" role="tablist">
				<button v-for="item in TRACKER_TABS" :key="item" type="button" role="tab" :aria-selected="tab === item" :class="{ 'is-on': tab === item }" @click="tab = item">{{ item }}<span class="woa-tabs__count">{{ counts[item] }}</span></button>
			</div>
			<div class="woa-filters">
				<LinkField v-model="filters.supplier" label="Supplier" doctype="Supplier" :allow-create="false" show-clear placeholder="All suppliers" />
				<LinkField v-model="filters.process_name" label="Process" doctype="YRP Process" :allow-create="false" show-clear placeholder="All processes" />
				<LinkField v-model="filters.lot" label="Lot" doctype="SD YRP Lot" :allow-create="false" show-clear placeholder="All lots" />
			</div>
			<div class="woa-table-wrap">
				<table class="woa-table" aria-label="Work Order Assignments">
					<thead><tr><th>Assignment</th><th>Date</th><th>Process</th><th>Supplier</th><th>Lots</th><th class="woa-num">Qty</th><th>Status</th></tr></thead>
					<tbody>
						<tr v-if="loading"><td colspan="7"><Skeleton height="28px" /></td></tr>
						<tr v-else-if="!shown.length"><td colspan="7" class="woa-empty">No assignments</td></tr>
						<tr v-for="row in shown" v-else :key="row.name" tabindex="0" @click="open(row)" @keydown.enter="open(row)">
							<td class="woa-nowrap"><RouterLink :to="{ name: routes.view, params: { assignmentId: row.name } }" @click.stop>{{ row.name }}</RouterLink></td>
							<td data-label="Date" class="woa-nowrap">{{ formatDisplayDate(row.assignment_date) }}</td>
							<td data-label="Process">{{ row.process_name }}</td>
							<td data-label="Supplier">{{ row.supplier }}</td>
							<td><div class="woa-pills"><span v-for="(line, index) in row.lines" :key="index" class="woa-pill" :class="`woa-pill--${STATUS_TONES[line.line_status]}`">{{ line.lot }} · {{ line.item }} · {{ row.docstatus === 2 ? "Cancelled" : line.line_status }}</span></div></td>
							<td class="woa-num" data-label="Qty">{{ formatQuantity(row.total_quantity, row.uom) }}</td>
							<td><DocumentStatusBadge :label="row.status" :tone="STATUS_TONES[row.status]" /></td>
						</tr>
					</tbody>
				</table>
			</div>
		</section>
	</DepartmentPage>
</template>

<script setup>
import Button from "primevue/button"
import Message from "primevue/message"
import Skeleton from "primevue/skeleton"
import { computed, onMounted, reactive, ref, watch } from "vue"
import { useRouter } from "vue-router"
import { getWoAssignmentListCapabilities, getWoAssignmentTracker } from "../../../api/woAssignment.js"
import DepartmentPage from "../../../components/DepartmentPage.vue"
import LinkField from "../../../components/common/LinkField.vue"
import WorkspaceLoadError from "../../../components/common/WorkspaceLoadError.vue"
import DocumentStatusBadge from "../../../components/documents/DocumentStatusBadge.vue"
import InlinePageNavigation from "../../../components/navigation/InlinePageNavigation.vue"
import { formatDisplayDate } from "../../../utils/dateFormat.js"
import { formatQuantity, rowsForTab, STATUS_TONES, tabCounts, TRACKER_TABS, WO_ASSIGNMENT_ROUTES as routes } from "./woAssignmentViews.js"

const router = useRouter()
const capabilities = ref({})
const rows = ref([])
const error = ref("")
const loading = ref(true)
const tab = ref("Pending")
const filters = reactive({ supplier: "", process_name: "", lot: "" })
const shown = computed(() => rowsForTab(rows.value, tab.value))
const counts = computed(() => tabCounts(rows.value))
let sequence = 0
let timer = null

async function load() {
	const current = ++sequence
	loading.value = true; error.value = ""
	try {
		if (!capabilities.value.can_read) capabilities.value = await getWoAssignmentListCapabilities()
		if (!capabilities.value.can_read) return
		const result = await getWoAssignmentTracker({ ...filters })
		if (current === sequence) rows.value = result.rows || []
	} catch (reason) { if (current === sequence) error.value = reason.message }
	finally { if (current === sequence) loading.value = false }
}
function open(row) { router.push({ name: routes.view, params: { assignmentId: row.name } }) }
watch(filters, () => { clearTimeout(timer); timer = setTimeout(load, 300) })
onMounted(load)
</script>

<style scoped>
.woa-list { display: grid; gap: var(--erp-space-3); min-width: 0; }
.woa-list__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.woa-list__title { display: flex; align-items: center; gap: 10px; }
.woa-list__title h1 { margin: 0; }
.woa-tabs { display: flex; gap: 4px; flex-wrap: wrap; border-bottom: 1px solid var(--erp-border); }
.woa-tabs button { display: inline-flex; align-items: center; gap: 6px; padding: 8px 12px; border: 0; border-bottom: 2px solid transparent; background: none; color: var(--erp-text-muted); font: inherit; cursor: pointer; }
.woa-tabs button.is-on { border-bottom-color: var(--erp-accent); color: var(--erp-text); font-weight: 600; }
.woa-tabs__count { padding: 0 6px; border-radius: var(--erp-pill-radius); background: var(--erp-surface-muted); font-size: var(--erp-font-size-caption); }
.woa-filters { display: grid; grid-template-columns: repeat(3, minmax(0, 260px)); gap: 12px; align-items: end; }
.woa-table-wrap { overflow-x: auto; border: 1px solid var(--erp-border); border-radius: var(--erp-panel-radius); background: var(--erp-surface); }
.woa-table { width: 100%; border-collapse: collapse; }
.woa-table th, .woa-table td { padding: 10px 12px; border-bottom: 1px solid var(--erp-border-subtle, var(--erp-border)); text-align: left; vertical-align: top; }
.woa-table th { color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); font-weight: 600; background: var(--erp-surface-soft, var(--erp-surface)); }
.woa-table tbody tr { cursor: pointer; }
.woa-table tbody tr:hover { background: var(--erp-surface-muted); }
.woa-num { text-align: right !important; white-space: nowrap; }
.woa-empty { text-align: center !important; color: var(--erp-text-muted); padding: 28px !important; }
.woa-pills { display: flex; flex-direction: column; align-items: flex-start; gap: 3px; }
.woa-nowrap { white-space: nowrap; }
.woa-pill { padding: 1px 8px; border-radius: var(--erp-pill-radius); border: 1px solid var(--erp-border); font-size: var(--erp-font-size-caption); white-space: nowrap; }
.woa-pill--warning { background: var(--erp-attention-soft); color: var(--erp-attention); border-color: transparent; }
.woa-pill--info { background: var(--erp-info-soft, #e6eef6); color: var(--erp-info, #2f5d8a); border-color: transparent; }
.woa-pill--success { background: var(--erp-success-soft); color: var(--erp-success); border-color: transparent; }
@media (max-width: 720px) {
	.woa-filters { grid-template-columns: minmax(0, 1fr); }
	.woa-table thead { display: none; }
	.woa-table, .woa-table tbody, .woa-table tr, .woa-table td { display: block; width: 100%; }
	.woa-table tr { border-bottom: 1px solid var(--erp-border); }
	.woa-table td { border: 0; padding: 4px 12px; }
	.woa-num { text-align: left !important; }
	.woa-pill { white-space: normal; }
}
</style>
