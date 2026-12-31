<script setup>
import { computed, onMounted, ref } from "vue"
import { useRoute, useRouter } from "vue-router"
import { getSalesPersonLabel } from "@/api/sales-rep"
import { formatNumber } from "@/components/list/format"
import Icon from "@/components/ui/Icon.vue"
import CategoryBreakdown from "./CategoryBreakdown.vue"
import SalesRepToolbar from "./SalesRepToolbar.vue"
import { getTileValue } from "./sales-rep"
import { useSalesRepRun } from "./useSalesRepRun"
import VisitBreakdown from "./VisitBreakdown.vue"
import SalesPersonPanel from "./SalesPersonPanel.vue"
import AttendanceView from "./AttendanceView.vue"
import { toReportFilters } from "@/components/report/view"

/** Sales Person performance, attendance and its master record for the selected window. */
const props = defineProps({
	config: { type: Object, required: true },
	name: { type: String, required: true },
})
const route = useRoute()
const router = useRouter()
const label = ref(props.name)
const { values, setFilters, result, isLoading, error, invalid, start } = useSalesRepRun(props.config, () => ({ sales_person: props.name }))
const summary = computed(() => result.value?.summary ?? [])
const visits = computed(() => getTileValue(summary.value, "visits"))
const KPIS = [
	{ key: "visits", label: "Total Visits", icon: "mapPin", tone: "bg-accent-soft text-accent" },
	{ key: "boxes", label: "Total Boxes", icon: "package", tone: "bg-surface-amber-1 text-ink-amber-3" },
	{ key: "orders", label: "Order Visits", icon: "orders", tone: "bg-surface-green-1 text-ink-green-3" },
	{ key: "no_order", label: "No-Order Visits", icon: "ban", tone: "bg-surface-red-1 text-ink-red-4" },
	{ key: "order_percent", label: "Order %", icon: "percent", tone: "bg-surface-blue-1 text-ink-blue-3", suffix: "%" },
	{ key: "customers", label: "Customers", icon: "users", tone: "bg-surface-gray-2 text-ink-gray-8" },
]

function getKpiText(kpi) {
	const value = getTileValue(summary.value, kpi.key)
	return kpi.suffix ? `${Number(value).toFixed(1)}${kpi.suffix}` : formatNumber(value)
}

function back() {
	const { document: _document, ...query } = route.query
	router.push({ query })
}

onMounted(async () => {
	label.value = await getSalesPersonLabel(props.name)
})
</script>

<template>
	<section class="flex min-h-0 flex-col gap-4 overflow-auto *:shrink-0" data-sales-person-detail>
		<div class="flex flex-wrap items-center justify-between gap-3 border-b border-outline-gray-1 pb-3">
			<div class="flex min-w-0 items-center gap-2.5">
				<button type="button" class="grid size-7 place-items-center rounded-lg text-ink-gray-5 hover:bg-surface-gray-2" aria-label="All Sales Persons" data-sales-person-back @click="back">
					<Icon name="arrowLeft" :size="16" />
				</button>
				<div class="min-w-0">
					<p class="text-[11px] leading-tight text-ink-gray-5">All Sales Persons</p>
					<p class="truncate text-sm leading-tight font-semibold text-ink-gray-9">{{ label }}</p>
				</div>
			</div>
			<SalesRepToolbar :config="config" :values="values" :is-loading="isLoading" :invalid="invalid" :generated-at="result?.prepared_at" @replace="setFilters" @refresh="start({ force: true })" />
		</div>
		<p v-if="error" role="alert" class="rounded-lg border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4">{{ error }}</p>
		<p v-else-if="!result" class="py-16 text-center text-sm text-ink-gray-5">Loading summary...</p>
		<template v-else>
			<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
				<div v-for="kpi in KPIS" :key="kpi.key" class="rounded-xl border border-outline-gray-1 bg-surface-cards p-3.5" :data-kpi="kpi.key">
					<div class="mb-2 flex items-center gap-2">
						<span class="grid size-7 place-items-center rounded-lg" :class="kpi.tone"><Icon :name="kpi.icon" :size="14" /></span>
						<span class="text-[11px] font-medium tracking-wide text-ink-gray-5 uppercase">{{ kpi.label }}</span>
					</div>
					<p class="text-xl font-bold text-ink-gray-9 tabular-nums">{{ getKpiText(kpi) }}</p>
				</div>
			</div>
			<CategoryBreakdown :categories="result.chart.categories" :empty-text="visits ? 'No category data available for this sales person.' : ''" />
			<AttendanceView :sales-person="name" :from-date="toReportFilters(config.filters, values).from_date" :to-date="toReportFilters(config.filters, values).to_date" />
			<SalesPersonPanel :name="name" />
			<VisitBreakdown v-if="visits" :with-order="getTileValue(summary, 'orders')" :without-order="getTileValue(summary, 'no_order')" />
			<p v-else class="py-8 text-center text-sm text-ink-gray-5">No visit data found for this sales person in the selected period.</p>
		</template>
	</section>
</template>
