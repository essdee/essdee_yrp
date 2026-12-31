<script setup>
import { computed, reactive, ref, watch } from "vue"
import { getProcessDashboard } from "@/api/audit"
import { getStatusColor } from "@/config/status"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"
import Button from "@/components/ui/Button.vue"
import DateInput from "@/components/ui/DateInput.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { FINDING, PROCESS_AUDIT, formatLakhs, getCurrentMonth, getMonthOptions, getMonthRange } from "./process"

/** Audit > Dashboard: the IAD Action Taken Dashboard. Findings of a month (or a custom From/To range), optionally of
 * one department (the filter only for users who see every department; the rest see their own) and one process:
 * counts, revenue impact in lakhs, and the split by department, process, month (last six) and risk. */
const filters = reactive({ month: getCurrentMonth(), from_date: "", to_date: "", department: "", process: "" })
const isCustom = ref(false)
const monthOptions = getMonthOptions()
const data = ref(null)
const isLoading = ref(false)
const error = ref("")

const range = computed(() => (isCustom.value ? { from_date: filters.from_date, to_date: filters.to_date } : getMonthRange(filters.month)))
const cards = computed(() => {
	const values = data.value?.cards ?? {}
	return [
		{ key: "all", label: "All", value: values.all ?? 0, icon: "list" },
		{ key: "pending", label: "Pending", value: values.pending ?? 0, icon: "clock", tone: "text-ink-orange-3" },
		{ key: "overdue", label: "Overdue", value: values.overdue ?? 0, icon: "warning", tone: "text-ink-red-4" },
		{ key: "closed", label: "Closed", value: values.closed ?? 0, icon: "circleCheck", tone: "text-ink-green-3" },
		{ key: "critical_major_open", label: "Critical + Major open", value: values.critical_major_open ?? 0, icon: "shieldAlert", tone: "text-ink-red-4" },
		{ key: "revenue_at_risk", label: "Revenue at risk", value: formatLakhs(values.revenue_at_risk), icon: "wallet", tone: "text-ink-red-4" },
		{ key: "revenue_closed", label: "Revenue closed", value: formatLakhs(values.revenue_closed), icon: "wallet", tone: "text-ink-green-3" },
	]
})
const departmentOptions = computed(() => data.value?.departments ?? [])
const COUNTS = [["all", "All"], ["pending", "Pending"], ["overdue", "Overdue"], ["closed", "Closed"]]
const RISK_COUNTS = [["critical", "Critical"], ["major", "Major"], ["minor", "Minor"]]
/** Each split: its rows, the first (sticky) column, the counts, then Revenue at risk; Department-wise adds the
 * risk split. A table from md; on phones each row is a card (name, at risk, counts, risk chips). */
const tables = computed(() => [
	{ key: "department", title: "Department-wise", rows: data.value?.by_department ?? [], first: { label: "Department", value: (row) => row.department }, counts: COUNTS, risks: true },
	{ key: "process", title: "Process-wise", rows: data.value?.by_process ?? [], first: { label: "Process", value: (row) => row.process_name || row.process }, counts: COUNTS },
	{ key: "month", title: "Month by month", rows: data.value?.by_month ?? [], first: { label: "Month", value: (row) => row.label || row.month }, counts: [["all", "Raised"], ["closed", "Closed"], ["overdue", "Overdue"]] },
	{ key: "risk", title: "Risk split", rows: data.value?.by_risk ?? [], first: { label: "Risk", value: (row) => row.risk, pill: true }, counts: [["all", "All"], ["pending", "Pending"]] },
])
const riskColor = (risk) => getStatusColor("EYP Audit Finding Risk", risk)

let generation = 0
/** A newer load wins; a custom range waits for both dates. */
async function load() {
	const { from_date, to_date } = range.value
	if (!from_date || !to_date) return
	const loading = ++generation
	isLoading.value = true
	error.value = ""
	try {
		const result = await getProcessDashboard({ from_date, to_date, department: filters.department, process: filters.process })
		if (loading === generation) data.value = result
	} catch (loadError) {
		if (loading === generation) error.value = loadError.message || "Failed to load the dashboard"
	} finally {
		if (loading === generation) isLoading.value = false
	}
}

function toggleCustom() {
	isCustom.value = !isCustom.value
	if (isCustom.value && !filters.from_date) Object.assign(filters, getMonthRange(filters.month))
}

watch([range, () => filters.department, () => filters.process], load, { immediate: true })
/** A finding or a process audit changed elsewhere re-reads the dashboard. */
useDoctypeUpdates(PROCESS_AUDIT, load)
useDoctypeUpdates(FINDING, load)
</script>

<template>
	<section class="flex flex-col gap-4" data-process-dashboard>
		<div class="flex flex-col gap-3 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-3">
			<div class="flex items-center justify-between gap-2">
				<h2 class="flex items-center gap-2 text-base font-semibold text-ink-gray-9"><Icon name="barChart" :size="16" class="text-accent" />IAD Action Taken Dashboard</h2>
				<Spinner v-if="isLoading" :size="14" />
			</div>
			<div class="grid grid-cols-2 items-end gap-3 sm:flex sm:flex-wrap">
				<div v-if="!isCustom" class="col-span-2 sm:w-44">
					<Select v-model="filters.month" label="Month" :options="monthOptions" no-blank data-process-dashboard-month />
				</div>
				<template v-else>
					<div class="sm:w-40"><DateInput v-model="filters.from_date" label="From" data-process-dashboard-from /></div>
					<div class="sm:w-40"><DateInput v-model="filters.to_date" label="To" :min="filters.from_date" data-process-dashboard-to /></div>
				</template>
				<div v-if="departmentOptions.length" class="sm:w-48" data-process-dashboard-department>
					<Select v-model="filters.department" label="Department" placeholder="All departments" :options="departmentOptions" />
				</div>
				<div class="sm:w-52" data-process-dashboard-process>
					<LinkInput v-model="filters.process" doctype="EYP Audit Process" label="Process" placeholder="All processes" />
				</div>
				<Button variant="ghost" class="col-span-2 justify-self-start" data-process-dashboard-custom @click="toggleCustom">
					<Icon name="calendar" :size="14" />{{ isCustom ? "Month-wise" : "Custom dates" }}
				</Button>
			</div>
		</div>

		<p v-if="error" role="alert" class="rounded-xl border border-outline-red-2 bg-surface-red-1 p-3 text-sm text-ink-red-4">{{ error }}</p>
		<p v-if="isLoading && !data" role="status" class="flex items-center justify-center gap-2 py-10 text-sm text-ink-gray-5"><Spinner :size="16" />Loading dashboard…</p>

		<template v-if="data">
			<div class="grid grid-cols-2 gap-3 md:grid-cols-4" data-process-dashboard-cards>
				<div v-for="card in cards" :key="card.key" class="flex flex-col gap-1 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-3" :data-process-card="card.key">
					<span class="flex items-center gap-1.5 text-xs font-medium text-ink-gray-5"><Icon :name="card.icon" :size="14" :class="card.tone ?? 'text-accent'" />{{ card.label }}</span>
					<span class="text-2xl font-semibold text-ink-gray-9 tabular-nums" data-process-card-value>{{ card.value }}</span>
				</div>
			</div>
			<p class="text-xs text-ink-gray-5">Amounts in lakhs. Revenue closed is the revenue impact of closed findings; at risk is of findings not yet closed.</p>

			<div class="grid gap-4 xl:grid-cols-2">
				<section v-for="table in tables" :key="table.key" class="flex min-w-0 flex-col gap-2 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-3" :data-process-table="table.key">
					<h3 class="text-base font-semibold text-ink-gray-9">{{ table.title }}</h3>
					<p v-if="!table.rows.length" class="text-sm text-ink-gray-5">No findings</p>
					<div v-else class="hidden overflow-x-auto rounded-md border border-outline-gray-2 md:block">
						<table class="w-full text-sm tabular-nums">
							<thead class="bg-surface-gray-1 text-xs font-semibold text-ink-gray-6">
								<tr>
									<th class="sticky left-0 z-10 min-w-[100px] bg-surface-gray-1 px-2 py-2 text-left">{{ table.first.label }}</th>
									<th v-for="[key, label] in table.counts" :key="key" class="px-2 py-2 text-right whitespace-nowrap">{{ label }}</th>
									<th class="px-2 py-2 text-right">Revenue at risk</th>
									<th v-if="table.risks" class="px-2 py-2 text-left whitespace-nowrap" title="Critical / Major / Minor">Risk (C/M/m)</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-outline-gray-1">
								<tr v-for="(row, index) in table.rows" :key="index" data-process-table-row>
									<td class="sticky left-0 z-10 min-w-[100px] bg-surface-cards px-2 py-2 text-left text-xs font-medium break-words text-ink-gray-9">
										<IndicatorPill v-if="table.first.pill" :label="table.first.value(row)" :color="riskColor(row.risk)" />
										<template v-else>{{ table.first.value(row) }}</template>
									</td>
									<td v-for="[key] in table.counts" :key="key" class="px-2 py-2 text-right whitespace-nowrap text-ink-gray-8">{{ row[key] ?? 0 }}</td>
									<td class="px-2 py-2 text-right whitespace-nowrap text-ink-gray-8">{{ formatLakhs(row.revenue_at_risk) }}</td>
									<td v-if="table.risks" class="px-2 py-2" data-process-table-risks>
										<span class="flex gap-1">
											<IndicatorPill v-for="[key, label] in RISK_COUNTS" :key="key" :label="String(row[key] ?? 0)" :color="riskColor(label)" :title="label" />
										</span>
									</td>
								</tr>
							</tbody>
						</table>
					</div>
					<ul v-if="table.rows.length" class="flex flex-col divide-y divide-outline-gray-1 rounded-md border border-outline-gray-2 md:hidden">
						<li v-for="(row, index) in table.rows" :key="index" class="flex flex-col gap-2 p-2.5 tabular-nums" data-process-card-row>
							<div class="flex items-start justify-between gap-2">
								<IndicatorPill v-if="table.first.pill" :label="table.first.value(row)" :color="riskColor(row.risk)" />
								<span v-else class="min-w-0 text-sm font-semibold break-words text-ink-gray-9">{{ table.first.value(row) }}</span>
								<span class="shrink-0 text-sm font-semibold whitespace-nowrap text-ink-gray-9" title="Revenue at risk" data-process-card-row-amount>{{ formatLakhs(row.revenue_at_risk) }}</span>
							</div>
							<dl class="grid grid-cols-4 gap-1">
								<div v-for="[key, label] in table.counts" :key="key" class="flex flex-col">
									<dt class="text-[11px] text-ink-gray-5">{{ label }}</dt>
									<dd class="text-sm font-medium text-ink-gray-8">{{ row[key] ?? 0 }}</dd>
								</div>
							</dl>
							<div v-if="table.risks" class="flex flex-wrap gap-1.5">
								<IndicatorPill v-for="[key, label] in RISK_COUNTS" :key="key" :label="`${label} ${row[key] ?? 0}`" :color="riskColor(label)" />
							</div>
						</li>
					</ul>
				</section>
			</div>
		</template>
	</section>
</template>
