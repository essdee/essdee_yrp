<script setup>
import { computed, ref, watch } from "vue"
import { storeToRefs } from "pinia"
import ListFilters from "@/components/list/ListFilters.vue"
import { formatDate, formatNumber } from "@/components/list/format"
import { validateFilters } from "@/components/list/filters"
import { useOrderDashboardStore } from "@/stores/order-dashboard"
import { createPageLoader, useReportRun } from "@/components/report/useReportRun"
import ReportGeneratedAt from "@/components/report/ReportGeneratedAt.vue"
import { toReportFilters } from "@/components/report/view"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import CustomerName from "@/components/customer/CustomerName.vue"
import { canRunReport } from "@/permissions"
import { DASHBOARD_CARDS, getCategorisation, getTotals, toRows } from "./dashboard"
import OrderFlowChart from "./OrderFlowChart.vue"

/** Orders Dashboard: overview bar, the six box tiles and Order Flow, Category Comparison and
 * Categorization Summary, from one Order Dashboard run that includes the Order Categorisation rows. */
const CATEGORISATION = "order-categorisation"
const props = defineProps({ config: { type: Object, required: true } })

const dashboard = useOrderDashboardStore()
const { filters: values } = storeToRefs(dashboard)
const categorisationRows = ref([])
const { state, run } = useReportRun(props.config.key, loadDashboard)
const canCategorise = canRunReport(CATEGORISATION)
const categories = computed(() => getCategorisation(categorisationRows.value))
const hasCategories = computed(() => state.status === "ready" || categorisationRows.value.length > 0)
const generatedAt = ref("")
const lastTotals = ref(null)

const invalid = computed(() => validateFilters(props.config.filters, values.value))
const isLoading = computed(() => ["submitting", "queued", "running", "loading"].includes(state.status))
const totals = computed(() => lastTotals.value ?? getTotals())
const period = computed(() => values.value.dates ?? ["", ""])
const error = computed(() => invalid.value || (state.status === "failed" ? state.error?.message || "Failed to load order summary" : ""))

/** The cards' totals and, for a user who may run Order Categorisation, its rows: one report run. */
async function loadDashboard(reportRun, onProgress) {
	const rows = []
	await createPageLoader((chunk) => rows.push(...toRows(chunk)))(reportRun, onProgress)
	categorisationRows.value = rows
}

function start(options) {
	if (invalid.value) return
	run({ ...toReportFilters(props.config.filters, values.value), include_categorisation: canCategorise ? 1 : 0 }, options)
}

// Fusion fetches fresh totals whenever this dashboard opens or its filters change.
watch(() => JSON.stringify(values.value), () => start({ force: true }), { immediate: true })
watch(
	() => state.status,
	(status) => {
		if (status !== "ready") return
		lastTotals.value = getTotals(state.result?.summary)
		generatedAt.value = state.result?.prepared_at ?? ""
	},
)
</script>

<template>
	<section class="flex min-h-0 flex-col gap-4 overflow-auto" data-order-dashboard>
		<div class="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-outline-gray-1 bg-surface-cards p-3 max-sm:flex-col max-sm:items-stretch">
			<div class="flex min-w-0 flex-1 items-center gap-2.5">
				<span class="grid size-9 shrink-0 place-items-center rounded-xl bg-surface-blue-1 text-ink-blue-3" aria-hidden="true">
					<Icon name="calendar" :size="17" />
				</span>
				<div class="min-w-0">
					<p class="text-xs font-semibold text-ink-gray-8">Performance overview</p>
					<p class="truncate text-[11px] text-ink-gray-5" data-dashboard-period>{{ formatDate(period[0]) }} to {{ formatDate(period[1]) }}</p>
					<ReportGeneratedAt v-if="generatedAt" class="mt-0.5" :at="generatedAt" />
				</div>
			</div>
			<div class="flex items-center justify-end gap-2">
				<ListFilters :filters="config.filters" :values="values" drawer :title="config.filterTitle" @replace="dashboard.setFilters" />
				<Button variant="outline" :loading="isLoading" title="Refresh dashboard" aria-label="Refresh dashboard" :disabled="Boolean(invalid)" @click="start({ force: true })">
					<Icon v-if="!isLoading" name="refresh" :size="15" />
				</Button>
			</div>
		</div>

		<p v-if="error" role="alert" class="rounded-md border border-outline-red-3/20 bg-surface-red-1 p-3 text-sm text-ink-red-4" data-dashboard-error>{{ error }}</p>

		<div class="grid grid-cols-2 gap-3 sm:grid-cols-3 xl:grid-cols-6">
			<div v-for="card in DASHBOARD_CARDS" :key="card.key" class="rounded-lg border border-outline-gray-1 bg-surface-cards p-4" :data-dashboard-card="card.key">
				<div v-if="isLoading && !lastTotals" class="h-[26px] w-[70%] animate-pulse rounded-sm bg-surface-gray-2" />
				<template v-else>
					<p class="text-xs font-medium text-ink-gray-5">{{ card.label }}</p>
					<p class="mt-1 text-2xl font-semibold tabular-nums" :class="card.tone">
						{{ error ? "Unavailable" : formatNumber(totals[card.key]) }}
						<span v-if="!error" class="text-xs font-normal text-ink-gray-5">Boxes</span>
					</p>
				</template>
			</div>
		</div>

		<div class="grid gap-4 xl:grid-cols-[minmax(300px,0.7fr)_minmax(0,1.3fr)]">
			<div class="overflow-hidden rounded-lg border border-outline-gray-1 bg-surface-cards">
				<div class="border-b border-outline-gray-1 px-4 py-3">
					<h3 class="text-sm font-semibold text-ink-gray-9">Order Flow</h3>
					<p class="mt-0.5 text-[11px] text-ink-gray-5">Invoiced, in packing, packed, pending and cancelled boxes</p>
				</div>
				<div v-if="isLoading && !lastTotals" class="h-[280px] animate-pulse bg-surface-gray-2" />
				<OrderFlowChart v-else :totals="totals" />
			</div>
			<div v-if="canCategorise" class="overflow-hidden rounded-lg border border-outline-gray-1 bg-surface-cards" data-category-comparison>
				<div class="border-b border-outline-gray-1 px-4 py-3">
					<h3 class="text-sm font-semibold text-ink-gray-9">Category Comparison</h3>
				</div>
				<div v-if="isLoading && !hasCategories" class="h-[280px] animate-pulse bg-surface-gray-2" />
				<div v-else-if="categories.comparison.length" class="grid gap-2.5 px-4 pb-4 pt-3.5">
					<div class="mb-1 flex justify-end gap-4 text-[11px] text-ink-gray-5">
						<span class="flex items-center gap-1.5"><i class="size-2 rounded-xs bg-[#60a5fa]" />All dates</span>
						<span class="flex items-center gap-1.5"><i class="size-2 rounded-xs bg-[#34d399]" />Selected dates</span>
					</div>
					<div v-for="row in categories.comparison" :key="row.label" class="grid grid-cols-[minmax(110px,0.42fr)_minmax(170px,1fr)] items-center gap-3 max-sm:grid-cols-1 max-sm:gap-1">
						<span class="truncate text-xs capitalize text-ink-gray-5" :title="row.label">{{ row.label }}</span>
						<span class="grid gap-1">
							<span v-for="bar in [{ value: row.all, color: 'bg-[#60a5fa]' }, { value: row.selected, color: 'bg-[#34d399]' }]" :key="bar.color" class="relative h-[18px] overflow-hidden rounded bg-surface-gray-2">
								<span class="block h-full min-w-0.5 rounded opacity-80" :class="bar.color" :style="{ width: `${(bar.value / categories.max) * 100}%` }" />
								<strong class="absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] font-semibold leading-none tabular-nums text-ink-gray-8">{{ formatNumber(bar.value) }}</strong>
							</span>
						</span>
					</div>
				</div>
				<p v-else class="px-4 py-8 text-center text-sm text-ink-gray-5">No categorization summary for this period.</p>
			</div>
		</div>

		<div v-if="canCategorise" class="overflow-hidden rounded-lg border border-outline-gray-1 bg-surface-cards" data-categorization-summary>
			<div class="border-b border-outline-gray-1 px-4 py-3">
				<h3 class="text-sm font-semibold text-ink-gray-9">Categorization Summary</h3>
			</div>
			<div v-if="isLoading && !hasCategories" class="h-[300px] animate-pulse bg-surface-gray-2" />
			<div v-else class="grid gap-px bg-outline-gray-1 md:grid-cols-2 xl:grid-cols-3">
				<div v-for="group in categories.groups" :key="group.key" class="min-h-[140px] bg-surface-cards p-3" :data-category-group="group.key">
					<div class="mb-2 flex items-center justify-between gap-2">
						<p class="text-xs font-semibold text-ink-gray-8">{{ group.label }}</p>
						<span class="text-[10px] tabular-nums text-ink-gray-5">{{ group.rows.length }}</span>
					</div>
					<div v-if="group.rows.length" class="overflow-hidden rounded-sm border border-outline-gray-2">
						<div class="grid h-8 grid-cols-[minmax(0,1fr)_88px] items-center border-b border-outline-gray-2 bg-surface-gray-1 px-2 text-[10px] font-semibold text-ink-gray-5">
							<span>{{ group.entityLabel }}</span>
							<span class="text-right">Quantity (Box)</span>
						</div>
						<div class="max-h-56 overflow-y-auto">
							<div v-for="row in group.rows" :key="row.name" class="grid h-8 grid-cols-[minmax(0,1fr)_88px] items-center border-b border-outline-gray-1 px-2 text-xs last:border-b-0">
								<CustomerName v-if="group.entityLabel === 'Customer'" :customer="row.name" :label="row.label" />
								<span v-else class="truncate" :title="row.label">{{ row.label }}</span>
								<span class="text-right font-semibold tabular-nums">{{ formatNumber(row.quantity) }}</span>
							</div>
						</div>
					</div>
					<p v-else class="py-5 text-center text-xs text-ink-gray-5">No data</p>
				</div>
			</div>
		</div>
		<p v-if="state.result?.message" class="text-sm text-ink-gray-5" data-report-message>{{ state.result.message }}</p>
	</section>
</template>
