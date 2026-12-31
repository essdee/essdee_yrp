<script setup>
import { computed, ref, watch } from "vue"
import { getAttendance } from "@/api/sales-rep"
import { formatNumber } from "@/components/list/format"
import { toReportFilters } from "@/components/report/view"
import Icon from "@/components/ui/Icon.vue"
import CategoryBreakdown from "./CategoryBreakdown.vue"
import DailyBarChart from "./DailyBarChart.vue"
import SalesRepToolbar from "./SalesRepToolbar.vue"
import { getTileValue } from "./sales-rep"
import { useSalesRepRun } from "./useSalesRepRun"

/** Fusion's Sales Representative Summary: tiles, Attendance and Visits charts, Category Breakdown and the
 * Inactive Sales Reps, all on the shared date and party filters. */
const props = defineProps({ config: { type: Object, required: true } })
const { values, setFilters, result, isLoading, error, invalid, start } = useSalesRepRun(props.config)
const summary = computed(() => result.value?.summary ?? [])
const attendance = ref(null)
const attendanceError = ref("")

let request = 0
async function loadAttendance() {
	const version = ++request
	attendanceError.value = ""
	if (invalid.value) return
	try {
		const data = await getAttendance(toReportFilters(props.config.filters, values.value))
		if (version === request) attendance.value = data
	} catch (e) {
		if (version === request) attendanceError.value = e.message
	}
}
watch(() => JSON.stringify(values.value), loadAttendance, { immediate: true })

function refresh() {
	start({ force: true })
	loadAttendance()
}

const attendanceSeries = computed(() => {
	const days = attendance.value?.chart ?? []
	return [
		{ key: "present", label: "Present", tone: "bg-surface-green-3", values: days.map((day) => day.present) },
		{ key: "absent", label: "Absent", tone: "bg-ink-red-3", values: days.map((day) => day.total - day.present) },
	]
})
const visitSeries = computed(() => {
	const visits = result.value?.chart.visits ?? {}
	return [
		{ key: "with", label: "With Order", tone: "bg-accent", values: visits.with_order ?? [] },
		{ key: "without", label: "Without Order", tone: "bg-accent/35", values: visits.without_order ?? [] },
	]
})
</script>

<template>
	<section class="flex min-h-0 flex-col gap-4 overflow-auto *:shrink-0" data-sales-rep-summary>
		<SalesRepToolbar in-header :config="config" :values="values" :is-loading="isLoading" :invalid="invalid" :generated-at="result?.prepared_at" @replace="setFilters" @refresh="refresh" />
		<p v-if="error" role="alert" class="rounded-lg border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4">{{ error }}</p>
		<p v-else-if="!result" class="py-16 text-center text-sm text-ink-gray-5">{{ isLoading ? "Loading summary..." : "No data available. Use Filters to select a date range and apply." }}</p>
		<template v-else>
			<div class="flex flex-wrap gap-3">
				<div class="inline-flex items-center gap-3 rounded-xl border border-outline-gray-1 bg-surface-gray-1 p-4 sm:p-5" data-summary-tile="sales_reps">
					<Icon name="users" :size="18" class="text-ink-gray-5" />
					<span class="text-xs font-medium tracking-wide text-ink-gray-5 uppercase">Total Sales Reps</span>
					<p class="text-2xl font-bold text-ink-gray-9 tabular-nums">{{ formatNumber(getTileValue(summary, "sales_reps")) }}</p>
				</div>
				<div class="inline-flex items-center gap-3 rounded-xl border border-outline-gray-1 bg-surface-gray-1 p-4 sm:p-5" data-summary-tile="boxes">
					<span class="text-xs font-medium tracking-wide text-ink-gray-5 uppercase">Total Boxes Ordered</span>
					<p class="text-2xl font-bold text-accent tabular-nums">{{ formatNumber(getTileValue(summary, "boxes")) }}</p>
				</div>
			</div>
			<div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
				<DailyBarChart title="Attendance" :dates="attendance?.dates ?? result.chart.visits.dates" :series="attendanceSeries" />
				<DailyBarChart title="Visits" :dates="result.chart.visits.dates" :series="visitSeries" />
			</div>
			<CategoryBreakdown
				:categories="result.chart.categories"
				:empty-text="getTileValue(summary, 'visits') ? 'No category data available for the selected period.' : ''"
			/>
			<p v-if="attendanceError" role="alert" class="text-sm text-ink-red-4">{{ attendanceError }}</p>
			<section v-else-if="attendance" class="rounded-xl border border-outline-gray-1 bg-surface-cards p-4" data-inactive-reps>
				<div class="mb-1 flex items-center gap-2">
					<Icon name="userX" :size="16" class="text-ink-gray-5" />
					<h3 class="text-sm font-semibold text-ink-gray-9">Inactive Sales Reps</h3>
				</div>
				<p class="mb-3 text-[11px] text-ink-gray-5">Active sales reps with zero attendance in the selected date range</p>
				<p v-if="!attendance.inactive.length" class="py-6 text-center text-sm text-ink-gray-5">All sales reps have attendance in this period.</p>
				<div v-else class="divide-y divide-outline-gray-1">
					<div v-for="person in attendance.inactive" :key="person.name" class="flex items-center justify-between gap-3 py-2.5">
						<p class="min-w-0 truncate text-sm font-medium text-ink-gray-9">{{ person.sales_person_name }}</p>
						<span v-if="person.phone_no" class="text-xs whitespace-nowrap text-ink-gray-5">{{ person.phone_no }}</span>
					</div>
				</div>
			</section>
			<p v-if="result.message" class="text-sm text-ink-gray-5" data-report-message>{{ result.message }}</p>
		</template>
	</section>
</template>
