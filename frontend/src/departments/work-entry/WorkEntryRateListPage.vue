<template>
	<DepartmentPage title="Rate List" :back-to="backTo" :back-label="backLabel" :show-title="false" flat full-width inline-navigation>
		<WorkspaceLoadError
			v-if="loadError"
			:message="loadError"
			:loading="initialLoading"
			@retry="init"
		/>
		<WorkspaceLoadError
			v-else-if="!initialLoading && !canReadRates"
			title="Rate List unavailable"
			message="You do not have permission to view Rate List."
			:retryable="false"
		/>
		<div v-else class="we-dc-list erp-workspace">
			<ListView
				ref="listViewRef"
				:can-read="!initialLoading && canReadRates"
				doctype="SD YRP Work Entry Item Rate"
				title="Rate List"
				name-column-label="Rate"
				row-mark="RT"
				search-placeholder="Search Rate List…"
				:filters="baseFilters"
				:excluded-filter-fields="excludedFilterFields"
				:quick-filter-fields="quickFilterFields"
				:link-filters="linkFilters"
				:default-columns="defaultColumns"
				:extra-fields="extraFields"
				:column-labels="columnLabels"
				:allow-bulk-actions="isManager"
				:custom-bulk-actions="customBulkActions"
				default-order-by="modified desc"
				min-table-width="860px"
				viewport-bounded
				clickable
				@row-click="openDetailDialog"
			>
				<template #toolbar-actions>
					<div class="we-rate-toolbar-btns">
						<Button
							v-if="isSystemManager"
							:label="isCuttingScope ? 'Generate Cutting Rate' : 'Generate Ironing Rate'"
							icon="pi pi-bolt"
							severity="secondary"
							outlined
							@click="generatorVisible = true"
						/>
						<Button
							v-if="canCreateRates"
							:label="isManager ? 'New Item Rate' : 'Request Rate'"
							icon="pi pi-plus"
							class="list-primary-action"
							@click="openNewRateDialog"
						/>
					</div>
				</template>

				<template #cell-rate="{ value }">
					<strong v-if="value != null && Number(value) > 0" class="we-amount-value">
						{{ Number(value).toFixed(2) }}
					</strong>
					<span v-else class="we-muted">—</span>
				</template>

				<template #cell-requested_on="{ row, value }">
					<span
						v-if="value || row.creation"
						class="we-click-filter we-cell-date"
						:title="`Filter by date ${isoDateOf(value || row.creation)}`"
						@click.stop="filterByRequestedDate(value || row.creation)"
					>
						{{ formatTimestamp(value || row.creation) }}
					</span>
					<span v-else class="we-muted">—</span>
				</template>
			</ListView>
		</div>

		<WorkEntryRateDialog
			v-model:visible="dialogVisible"
			:mode="dialogMode"
			:record="dialogRecord"
			:locked="false"
			:context="context"
			:department-scope="props.departmentScope"
			@saved="onRateSaved"
		/>

		<WorkEntryRateGeneratorDialog
			v-if="isSystemManager"
			v-model:visible="generatorVisible"
			:department-scope="props.departmentScope"
			:context="context"
			@applied="onRatesGenerated"
		/>
	</DepartmentPage>
</template>

<script setup>
import "./workEntry.css"

import Button from "primevue/button"
import { useToast } from "primevue/usetoast"
import { computed, onMounted, ref } from "vue"

import DepartmentPage from "../../components/DepartmentPage.vue"
import ListView from "../../components/common/ListView.vue"
import WorkspaceLoadError from "../../components/common/WorkspaceLoadError.vue"
import WorkEntryRateDialog from "./WorkEntryRateDialog.vue"
import WorkEntryRateGeneratorDialog from "./WorkEntryRateGeneratorDialog.vue"
import {
	bulkCancelRates,
	getWorkEntryContext,
} from "./workEntryApi.js"
import {
	MANUAL_OPERATIONS,
	formatTimestamp,
} from "./workEntryUtils.js"

const props = defineProps({
	departmentScope: { type: String, default: "finishing" },
})

const toast = useToast()

const listViewRef = ref(null)
const initialLoading = ref(true)
const loadError = ref("")
const context = ref({})

const dialogVisible = ref(false)
const dialogMode = ref("add")
const dialogRecord = ref(null)
const generatorVisible = ref(false)

const isCuttingScope = computed(() => props.departmentScope === "cutting")
const backTo = computed(() => (isCuttingScope.value ? "/cutting" : "/finishing"))
const backLabel = computed(() => (isCuttingScope.value ? "Cutting" : "Finishing"))

const isManager = computed(() => Boolean(context.value?.can_approve_rates ?? context.value?.is_manager))
const isSystemManager = computed(() => Boolean(context.value?.is_system_manager))
const canReadRates = computed(() => Boolean(context.value?.can_read_rates ?? true))
const canCreateRates = computed(() => Boolean(context.value?.can_create_rates ?? true))
const allowedOperations = computed(() => {
	if (context.value?.allowed_operations?.length) return context.value.allowed_operations
	return isCuttingScope.value ? ["Cutting"] : MANUAL_OPERATIONS
})

const baseFilters = computed(() => (
	isCuttingScope.value
		? [["operation", "=", "Cutting"]]
		: [["operation", "in", allowedOperations.value]]
))
const excludedFilterFields = computed(() => (
	isCuttingScope.value ? ["operation", "uom", "requested_by"] : ["uom", "requested_by"]
))
const quickFilterFields = computed(() => (
	isCuttingScope.value ? ["item"] : ["item", "operation"]
))
const linkFilters = computed(() => (
	isCuttingScope.value
		? {}
		: { operation: { operation_name: ["in", allowedOperations.value] } }
))
const defaultColumns = computed(() => (
	isCuttingScope.value
		? ["item", "uom", "rate", "requested_on", "status"]
		: ["item", "operation", "uom", "rate", "requested_on", "status"]
))
const extraFields = [
	"item",
	"operation",
	"uom",
	"rate",
	"status",
	"requested_on",
	"note",
	"approver",
	"decided_by",
	"decided_on",
	"rejection_reason",
	"creation",
	"owner",
]
const columnLabels = {
	rate: "Rate (₹)",
	requested_on: "Requested On",
}

const customBulkActions = computed(() => {
	if (!isManager.value) return []
	return [
		{
			action: "expire",
			label: "Expire",
			icon: "pi pi-ban",
			severity: "danger",
			done: "expired",
			missed: "skipped",
			run: async (selected) => {
				const names = selected.map((row) => row.name).filter(Boolean)
				if (!names.length) return { done: [], failed: [] }
				const res = await bulkCancelRates(names)
				const done = res?.expired || res?.cancelled || []
				const failed = (res?.skipped || []).map((entry) => ({
					name: entry.name,
					error: entry.reason || "Skipped",
				}))
				return { done, failed }
			},
		},
	]
})

function isoDateOf(value) {
	const raw = String(value || "").trim()
	const match = raw.match(/^(\d{4}-\d{2}-\d{2})/)
	return match ? match[1] : ""
}

function filterByRequestedDate(value) {
	const day = isoDateOf(value)
	if (!day) return
	listViewRef.value?.applyFieldFilter?.(
		"requested_on",
		[`${day} 00:00:00`, `${day} 23:59:59`],
		{ operator: "between" },
	)
}

function openNewRateDialog() {
	dialogRecord.value = null
	dialogMode.value = isManager.value ? "add" : "request"
	dialogVisible.value = true
}

function openDetailDialog(row) {
	if (!row?.name) return
	dialogRecord.value = row
	dialogMode.value = "detail"
	dialogVisible.value = true
}

async function onRateSaved({ action } = {}) {
	const messages = {
		save: isManager.value ? "Item rate saved" : "Rate request sent for approval",
		approve: "Rate approved",
		reject: "Rate rejected",
		expire: "Rate expired",
	}
	toast.add({
		severity: action === "reject" || action === "expire" ? "info" : "success",
		summary: messages[action] || "Rate updated",
		life: 2800,
	})
	await listViewRef.value?.refresh?.()
}

async function onRatesGenerated(res = {}) {
	const entries = res?.updated_entries || 0
	const expired = res?.expired_rates?.length || 0
	toast.add({
		severity: "success",
		summary: "Rates updated",
		detail: `${entries} submitted ${entries === 1 ? "entry" : "entries"} updated${expired ? ` · ${expired} old rate(s) expired` : ""}.`,
		life: 3500,
	})
	await listViewRef.value?.refresh?.()
}

async function init() {
	initialLoading.value = true
	loadError.value = ""
	try {
		context.value = (await getWorkEntryContext(props.departmentScope)) || {}
	} catch (err) {
		loadError.value = err?.message || "Unable to load Rate List."
	} finally {
		initialLoading.value = false
	}
}

onMounted(init)
</script>

<style scoped>
.we-dc-list {
	padding-top: 0;
}

.we-rate-toolbar-btns {
	display: inline-flex;
	align-items: center;
	gap: 8px;
	flex-wrap: wrap;
}

.we-amount-value {
	color: var(--erp-text);
	font-weight: 600;
	font-variant-numeric: tabular-nums;
}

.we-muted {
	color: var(--erp-text-muted);
}

.we-cell-date {
	color: var(--erp-text-secondary);
	font-size: var(--erp-font-size-table);
	white-space: nowrap;
}

.we-click-filter {
	width: fit-content;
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
</style>
