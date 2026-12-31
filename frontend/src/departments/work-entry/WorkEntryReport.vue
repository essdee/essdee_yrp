<template>
	<ReportShell
		:title="title"
		:export-source="{ reportKey: activeReportKey }"
		:actions="[{ label: 'Download', icon: 'pi pi-download', visible: isBackgroundResult, command: download }]"
		copyable
		printable
		:print-subtitle="printSubtitle"
		:print-handler="printFormattedReport"
		:generated="generated"
		:loading="loading"
		:error="validationError"
		:has-results="hasResults"
		:generate-disabled="isBusy"
		:status-only="statusOnly"
		empty-title="No submitted work entries"
		empty-description="No submitted piece-rate work entries matched the selected date and employee filters."
		@generate="generate"
		@reset="reset"
	>
		<template #filters>
			<label class="we-report-summary-toggle">
				<Checkbox
					v-model="filters.summary"
					binary
					:input-id="`we-report-summary-${scope}`"
					data-testid="we-report-summary-check"
					@update:model-value="onSummaryChange"
				/>
				<span>Summary</span>
			</label>
			<DateField
				v-if="!filters.summary"
				v-model="filters.date"
				class="production-report-filter"
				label="Date"
				required
			/>
			<template v-else>
				<DateField
					v-model="filters.fromDate"
					class="production-report-filter"
					label="From Date"
					required
				/>
				<DateField
					v-model="filters.toDate"
					class="production-report-filter"
					label="To Date"
					required
				/>
			</template>
			<LinkField
				v-model="filters.employee"
				class="production-report-filter"
				doctype="Employee"
				label="Employee"
				placeholder="All employees — search ID or name…"
				show-clear
				:show-open-button="false"
				:allow-create="false"
				:search-handler="searchEmployees"
			/>
		</template>

		<template #status>
			<ReportRunStatus
				:state="state"
				:job="job"
				:generated-at="generatedAt"
				:tracking-started-at="trackingStartedAt"
				:show-generated="isBackgroundResult || reused"
				:error="reportError"
				determinate
				@rebuild="rebuild"
			/>
		</template>

		<template #metrics>
			<template v-if="isFinishing">
				<div class="report-metric">
					<i class="pi pi-indian-rupee" aria-hidden="true" />
					<div>
						<span>Salary Amount</span>
						<strong>{{ formatCurrency(metrics.salaryAmount) }}</strong>
					</div>
				</div>
				<div class="report-metric">
					<i class="pi pi-wallet" aria-hidden="true" />
					<div>
						<span>Total Advance</span>
						<strong>{{ formatCurrency(metrics.totalAdvance) }}</strong>
					</div>
				</div>
				<div class="report-metric">
					<i class="pi pi-check-circle" aria-hidden="true" />
					<div>
						<span>Total Salary</span>
						<strong>{{ formatCurrency(metrics.totalSalary) }}</strong>
					</div>
				</div>
			</template>
			<template v-else>
				<div class="report-metric">
					<i class="pi pi-box" aria-hidden="true" />
					<div>
						<span>Total Qty</span>
						<strong>{{ metrics.qtyByUom }}</strong>
					</div>
				</div>
				<div class="report-metric" :title="cuttingSalaryBreakdown(metrics) || undefined">
					<i class="pi pi-indian-rupee" aria-hidden="true" />
					<div>
						<span>Total Salary</span>
						<strong>{{ formatCurrency(metrics.totalSalary) }}</strong>
					</div>
				</div>
			</template>
		</template>

		<div class="we-report-days">
			<section
				v-for="section in displaySections"
				:key="section.key"
				class="we-day-section"
				:data-report-day="section.key"
			>
				<h3 class="we-day-date">{{ section.heading }}</h3>

				<div class="erp-table-wrap">
					<table class="erp-data-table report-table we-report-table">
						<caption class="we-table-caption">{{ section.heading }}</caption>
						<thead>
							<tr>
								<th scope="col">Emp ID</th>
								<th scope="col">Name</th>
								<th scope="col">Operation</th>
								<th v-if="isFinishing" scope="col" class="erp-number report-align-right">Advance</th>
								<th v-if="!isFinishing" scope="col" class="erp-number report-align-right">Total Qty</th>
								<th v-if="isFinishing" scope="col" class="erp-number report-align-right">Salary Amount</th>
								<th scope="col" class="erp-number report-align-right">Total Salary</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="(row, rowIdx) in section.rows" :key="`${section.key}-${row.employee}-${rowIdx}`">
								<td class="report-cell--id" :data-export-value="row.employee">
									<RouterLink
										v-if="row.work_entries?.length === 1"
										:to="entryLink(row.work_entries[0])"
										class="we-emp-link"
									>
										{{ row.employee }}
									</RouterLink>
									<strong v-else>{{ row.employee }}</strong>
								</td>
								<td class="report-cell--text">{{ row.employee_name || row.employee }}</td>
								<td class="report-cell--text">{{ row.operation || "—" }}</td>
								<td
									v-if="isFinishing"
									class="erp-number report-cell--num report-align-right"
									:data-export-value="row.advance"
								>
									{{ row.advance ? formatCurrency(row.advance) : "₹0.00" }}
								</td>
								<td
									v-if="!isFinishing"
									class="erp-number report-cell--num report-align-right"
									:data-export-value="row.qty_by_uom"
								>
									{{ row.qty_by_uom }}
								</td>
								<td
									v-if="isFinishing"
									class="erp-number report-cell--num report-align-right"
									:data-export-value="row.salary_amount"
								>
									{{ formatCurrency(row.salary_amount) }}
								</td>
								<td
									class="erp-number report-cell--num report-align-right report-cell--last-column"
									:data-export-value="row.total_value"
									:title="!isFinishing ? cuttingRowSalaryBreakdown(row) || undefined : undefined"
								>
									<strong>{{ formatCurrency(row.total_value) }}</strong>
								</td>
							</tr>
						</tbody>
					</table>
				</div>
			</section>
		</div>
	</ReportShell>
</template>

<script setup>
import Checkbox from "primevue/checkbox"
import { computed, reactive, ref, watch } from "vue"
import { RouterLink } from "vue-router"

import DateField from "../../components/common/DateField.vue"
import LinkField from "../../components/common/LinkField.vue"
import ReportRunStatus from "../../components/reports/ReportRunStatus.vue"
import ReportShell from "../../components/reports/ReportShell.vue"
import { formatDate, todayIso } from "../../components/reports/reportUtils.js"
import { useWebReport } from "../../composables/useWebReport.js"
import { searchWorkEntryReportEmployees } from "./workEntryApi.js"
import { printWorkEntryReport } from "./workEntryReportPrint.js"
import {
	buildWorkEntryReportRequest,
	computeWorkEntryReportMetrics,
	defaultSummaryWeekRange,
	defaultWorkEntryReportFilters,
	extractWorkEntryReportDays,
	extractWorkEntryReportSummaryRows,
	formatWorkEntryReportEmployeeOption,
	normalizeSingleEmployeeId,
	restoreWorkEntryReportFormState,
	validateWorkEntryReportFilters,
	workEntryReportKeys,
} from "./workEntryReportState.js"
import { formatCurrency } from "./workEntryUtils.js"

const props = defineProps({
	scope: {
		type: String,
		required: true,
		validator: (v) => ["cutting", "finishing"].includes(v),
	},
	title: {
		type: String,
		default: "Work Entry Report",
	},
})

const filters = reactive(defaultWorkEntryReportFilters(todayIso()))
const validationError = ref("")

const isFinishing = computed(() => props.scope === "finishing")
const scopeLabel = computed(() => (props.scope === "cutting" ? "Cutting" : "Finishing"))

const keys = computed(() => workEntryReportKeys(props.scope))
const dailyReport = useWebReport({ reportKey: keys.value.daily })
const rangeReport = useWebReport({ reportKey: keys.value.range })
const activeReport = computed(() => (filters.summary ? rangeReport : dailyReport))
const activeReportKey = computed(() => (filters.summary ? keys.value.range : keys.value.daily))

const state = computed(() => activeReport.value.state.value)
const payload = computed(() => activeReport.value.payload.value)
const job = computed(() => activeReport.value.job.value)
const generatedAt = computed(() => activeReport.value.generatedAt.value)
const reused = computed(() => activeReport.value.reused.value)
const reportError = computed(() => activeReport.value.error.value)
const trackingStartedAt = computed(() => activeReport.value.trackingStartedAt.value)
const loading = computed(() => activeReport.value.loading.value)
const isBusy = computed(() => activeReport.value.isBusy.value)
const generated = computed(() => activeReport.value.generated.value)
const isBackgroundResult = computed(() => activeReport.value.isBackgroundResult.value)
const statusOnly = computed(() => activeReport.value.statusOnly.value)

const days = computed(() => extractWorkEntryReportDays(payload.value, props.scope))
const summaryRows = computed(() => extractWorkEntryReportSummaryRows(payload.value, props.scope))
const hasResults = computed(() =>
	filters.summary ? summaryRows.value.length > 0 : days.value.length > 0,
)
const metrics = computed(() =>
	computeWorkEntryReportMetrics(
		days.value,
		props.scope,
		filters.summary ? summaryRows.value : null,
	),
)

const summaryPeriodLabel = computed(() => {
	if (filters.fromDate && filters.toDate) {
		return `${formatDate(filters.fromDate)} to ${formatDate(filters.toDate)}`
	}
	if (filters.fromDate) return `From ${formatDate(filters.fromDate)}`
	if (filters.toDate) return `Up to ${formatDate(filters.toDate)}`
	return "Cumulative Summary"
})

const displaySections = computed(() => {
	if (filters.summary) {
		if (!summaryRows.value.length) return []
		return [
			{
				key: `${filters.fromDate || "start"}_${filters.toDate || "end"}`,
				heading: summaryPeriodLabel.value,
				rows: summaryRows.value,
			},
		]
	}
	return days.value.map((day) => ({
		key: day.date,
		heading: formatDate(day.date),
		rows: day.rows,
	}))
})

const printSubtitle = computed(() => {
	const emp = normalizeSingleEmployeeId(filters.employee)
	const empPart = emp ? `Employee: ${emp}` : "All employees"
	if (!filters.summary) {
		return `${scopeLabel.value} · ${formatDate(filters.date)} · ${empPart}`
	}
	return `${scopeLabel.value} · ${summaryPeriodLabel.value} · ${empPart}`
})

function cuttingSalaryBreakdown(summaryMetrics) {
	if (summaryMetrics.pcsSalary > 0 && summaryMetrics.dozenSalary > 0) {
		return `Pcs: ${formatCurrency(summaryMetrics.pcsSalary)} · Dozen: ${formatCurrency(summaryMetrics.dozenSalary)}`
	}
	return ""
}

function cuttingRowSalaryBreakdown(row) {
	if (row.pcs_salary > 0 && row.dozen_salary > 0) {
		return `Pcs: ${formatCurrency(row.pcs_salary)} · Dozen: ${formatCurrency(row.dozen_salary)}`
	}
	return ""
}

async function searchEmployees(text = "") {
	const rows = await searchWorkEntryReportEmployees(text, props.scope, 25)
	return (rows || []).map(formatWorkEntryReportEmployeeOption).filter(Boolean)
}

function entryLink(name) {
	return `/${props.scope}/work-entry/${encodeURIComponent(name)}`
}

function onSummaryChange(checked) {
	validationError.value = ""
	dailyReport.clear()
	rangeReport.clear()
	if (checked && (!filters.fromDate || !filters.toDate)) {
		const week = defaultSummaryWeekRange(todayIso())
		if (!filters.fromDate) filters.fromDate = week.fromDate
		if (!filters.toDate) filters.toDate = week.toDate
	} else if (!checked && !filters.date) {
		filters.date = todayIso()
	}
}

async function generate() {
	validationError.value = validateWorkEntryReportFilters(filters.summary, filters)
	if (validationError.value) return
	await activeReport.value.generate(buildWorkEntryReportRequest(filters.summary, filters))
}

function rebuild() {
	return activeReport.value.generate(buildWorkEntryReportRequest(filters.summary, filters), {
		refresh: true,
	})
}

function download() {
	return activeReport.value.download()
}

function printFormattedReport() {
	printWorkEntryReport({
		scope: props.scope,
		title: props.title,
		subtitle: printSubtitle.value,
		sections: displaySections.value,
		metrics: metrics.value,
	})
}

function reset() {
	Object.assign(filters, defaultWorkEntryReportFilters(todayIso()))
	validationError.value = ""
	dailyReport.clear()
	rangeReport.clear()
}

watch(
	rangeReport.activeFilters,
	(request) => {
		if (!request) return
		const restored = restoreWorkEntryReportFormState(request, true, todayIso())
		filters.summary = true
		filters.fromDate = restored.filters.fromDate
		filters.toDate = restored.filters.toDate
		filters.employee = restored.filters.employee
	},
	{ immediate: true, flush: "sync" },
)

watch(
	() => buildWorkEntryReportRequest(filters.summary, filters),
	(values) => activeReport.value.filtersChanged(values),
	{ deep: true },
)
</script>

<style scoped>
.we-report-summary-toggle {
	display: inline-flex;
	align-items: center;
	align-self: end;
	gap: var(--erp-space-2);
	min-height: var(--erp-control-height);
	color: var(--erp-text);
	font-size: var(--erp-font-size-table);
	font-weight: 600;
	cursor: pointer;
	user-select: none;
}

.we-report-days {
	display: grid;
	gap: var(--erp-space-4);
	min-width: 0;
}

.we-day-section {
	display: grid;
	gap: var(--erp-space-2);
	min-width: 0;
}

.we-day-date {
	margin: 0;
	padding: 6px 10px;
	color: var(--erp-text);
	background: var(--erp-surface-muted);
	border-radius: var(--erp-control-radius);
	font-size: var(--erp-font-size-table);
	font-weight: 700;
	font-variant-numeric: tabular-nums;
}

.we-table-caption {
	position: absolute;
	width: 1px;
	height: 1px;
	padding: 0;
	margin: -1px;
	overflow: hidden;
	clip: rect(0, 0, 0, 0);
	white-space: nowrap;
	border: 0;
}

.we-emp-link {
	color: var(--erp-accent-ink);
	font-weight: 700;
	text-decoration: none;
}

.we-emp-link:hover {
	text-decoration: underline;
}

.report-align-right {
	text-align: right;
}
</style>
