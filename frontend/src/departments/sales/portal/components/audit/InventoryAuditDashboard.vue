<script setup>
import { computed, onMounted, ref } from "vue"
import { getInventoryDashboard } from "@/api/audit"
import { statusColors } from "@/config/status"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import AuditLevelSummaryTable from "./AuditLevelSummaryTable.vue"
import { PERCENT_BAND_CLASSES, PERCENT_BAR_CLASSES, formatChange, formatCurrentLevel, formatCurrentLevelShort, formatPercent, getPercentBand } from "./audit"

/** Audit > Dashboard: one started or closed inventory audit at a glance (KPIs, level summary, L1/L2 against last
 * month, major observations and the last six months) for every location. The server picks the latest audit until
 * the user chooses a month. A Not Audited location has no score or level: a muted "Not audited" chip. */
const STATUS_COLORS = statusColors["EYP Inventory Audit"]
const OBSERVATION_ICONS = { decline: "warning", improvement: "circleCheck", info: "info" }
const OBSERVATION_CLASSES = { decline: "text-ink-red-4", improvement: "text-ink-green-3", info: "text-ink-gray-5" }

const data = ref(null)
/** The month picker: the chosen month while it loads, back to the shown audit's month if the load fails. */
const selected = ref("")
const isLoading = ref(false)
const error = ref("")

const periodOptions = computed(() => (data.value?.periods ?? []).map((period) => ({ value: period.name, label: period.period })))
const current = computed(() => data.value?.current ?? null)
const kpis = computed(() => data.value?.kpis ?? null)
const levelCounts = computed(() => (kpis.value?.level_counts ?? []).filter((row) => row.count))
const bandClass = (percent) => PERCENT_BAND_CLASSES[getPercentBand(percent)]
const changeClass = (change) => (change > 0 ? "text-ink-green-3 font-semibold" : change < 0 ? "text-ink-red-4 font-semibold" : "text-ink-gray-6")
/** A current level chip, coloured like the share of levels before it (all levels completed = green). */
function levelClass(level) {
	const levels = data.value?.levels ?? []
	if (!levels.length) return PERCENT_BAND_CLASSES.nil
	const before = level ? Math.max(levels.findIndex((row) => row.level_no === level), 0) : levels.length
	return PERCENT_BAND_CLASSES[getPercentBand(Math.round((100 * before) / levels.length))]
}
const formatPoints = (change) => (change > 0 ? `+${change}` : String(change))
const levelLabel = (index) => `L${data.value?.levels?.[index]?.level_no ?? index + 1}`
const isCurrentLevel = (month, index) => Boolean(month.current_level) && data.value?.levels?.[index]?.level_no === month.current_level
const barWidth = (percent) => `${Math.min(100, Math.max(0, percent ?? 0))}%`
/** A trend cell's exact level percents, one part per level; reads "L1 100 · L2 100 · L3 25 · L4 – · L5 –" when joined. */
const trendDetailParts = (percents) => (percents ?? []).map((percent, index) => `${index ? " · " : ""}${levelLabel(index)} ${percent ?? "–"}`)

// Trend cells ("supplier:month index") whose exact level percents are open.
const openTrendCells = ref(new Set())
function toggleTrendCell(key) {
	const open = new Set(openTrendCells.value)
	if (open.has(key)) open.delete(key)
	else open.add(key)
	openTrendCells.value = open
}

let generation = 0
/** The month the user picked; until then the server's latest audit. */
let chosen = null

/** A newer load wins (a quick second month choice). */
async function load(period) {
	const loading = ++generation
	isLoading.value = true
	error.value = ""
	try {
		const result = await getInventoryDashboard(period ? { month: period.month, year: period.year } : {})
		if (loading !== generation) return
		data.value = result
		selected.value = result.current?.name ?? ""
	} catch (loadError) {
		if (loading !== generation) return
		error.value = loadError.message || "Failed to load the dashboard"
		selected.value = current.value?.name ?? ""
	} finally {
		if (loading === generation) isLoading.value = false
	}
}

function choose(name) {
	selected.value = name
	const period = data.value?.periods?.find((row) => row.name === name)
	if (!period) return
	chosen = period
	load(period)
}

onMounted(() => load())
/** An audit started or closed elsewhere re-reads the month the user chose, else the server's latest audit. */
useDoctypeUpdates("EYP Inventory Audit", () => load(chosen))
</script>

<template>
	<section class="space-y-4 overflow-auto p-3 sm:p-5" data-audit-dashboard>
		<p v-if="isLoading && !data" role="status" class="flex items-center justify-center gap-2 py-16 text-sm text-ink-gray-5"><Spinner :size="16" />Loading dashboard…</p>
		<p v-else-if="error && !data" role="alert" class="rounded-xl border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4">{{ error }}</p>
		<div v-else-if="data && !current" class="flex flex-col items-center gap-3 py-16 text-ink-gray-5" data-audit-dashboard-empty>
			<Icon name="shieldCheck" :size="40" class="text-ink-gray-4" />
			<p class="text-sm">No inventory audit has started yet</p>
		</div>
		<template v-else-if="data">
			<div class="flex flex-wrap items-end gap-3 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-3">
				<Select :model-value="selected" label="Month" :options="periodOptions" class="min-w-44 flex-1 sm:flex-none" data-audit-dashboard-month @update:model-value="choose" />
				<div class="flex items-center gap-2 pb-1.5">
					<span class="text-base font-semibold text-ink-gray-9" data-audit-dashboard-period>{{ current.period }}</span>
					<IndicatorPill :label="current.status" :color="STATUS_COLORS[current.status] ?? 'gray'" />
					<Spinner v-if="isLoading" :size="14" />
				</div>
			</div>
			<p v-if="error" role="alert" class="rounded-xl border border-outline-red-2 bg-surface-red-1 p-3 text-sm text-ink-red-4">{{ error }}</p>

			<div class="grid grid-cols-2 gap-3 lg:grid-cols-4" data-audit-dashboard-kpis>
				<div class="flex flex-col gap-1 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-3" data-audit-kpi="score">
					<span class="flex items-center gap-1.5 text-xs font-medium text-ink-gray-5"><Icon name="shieldCheck" :size="14" class="text-accent" />Avg score</span>
					<span class="text-2xl font-semibold text-accent tabular-nums">{{ formatPercent(kpis.average_score) }}</span>
					<span v-if="kpis.average_change !== null && kpis.average_change !== undefined" class="flex items-center gap-1 text-xs tabular-nums" :class="changeClass(kpis.average_change)" data-audit-kpi-change>
						<Icon v-if="kpis.average_change" :name="kpis.average_change > 0 ? 'arrowUp' : 'arrowDown'" :size="12" />{{ formatPoints(kpis.average_change) }} pts vs last month
					</span>
					<span v-else class="text-xs text-ink-gray-5">No previous month</span>
				</div>
				<div class="flex flex-col gap-1 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-3" data-audit-kpi="closed">
					<span class="flex items-center gap-1.5 text-xs font-medium text-ink-gray-5"><Icon name="circleCheck" :size="14" class="text-ink-green-3" />Locations closed</span>
					<span class="text-2xl font-semibold text-ink-gray-9 tabular-nums">{{ current.locations_closed }}/{{ current.locations_total }}</span>
					<span v-if="current.locations_not_audited" class="text-xs text-ink-gray-5 tabular-nums" data-audit-kpi-not-audited>{{ current.locations_not_audited }} not audited</span>
				</div>
				<div class="flex flex-col gap-1 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-3" data-audit-kpi="declined">
					<span class="flex items-center gap-1.5 text-xs font-medium text-ink-gray-5"><Icon name="arrowDown" :size="14" class="text-ink-red-4" />Declined</span>
					<span class="text-2xl font-semibold tabular-nums" :class="kpis.declined ? 'text-ink-red-4' : 'text-ink-gray-9'">{{ kpis.declined }}</span>
					<span class="text-xs text-ink-gray-5">{{ kpis.improved }} improved</span>
				</div>
				<div class="flex flex-col gap-1 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-3" data-audit-kpi="top-level">
					<span class="flex items-center gap-1.5 text-xs font-medium text-ink-gray-5"><Icon name="arrowUp" :size="14" class="text-accent" />Top current level</span>
					<span class="text-2xl font-semibold text-ink-gray-9">{{ levelCounts.length ? formatCurrentLevel(kpis.top_current_level) : "–" }}</span>
					<span v-if="levelCounts.length" class="flex flex-wrap gap-1 text-[11px]" data-audit-level-counts>
						<span v-for="row in levelCounts" :key="row.current_level ?? 'all'" class="rounded-xs px-1.5 py-0.5 tabular-nums" :class="levelClass(row.current_level)" data-audit-level-count>{{ formatCurrentLevel(row.current_level) }} × {{ row.count }}</span>
					</span>
				</div>
			</div>

			<section class="flex flex-col gap-2 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-3" data-audit-dashboard-levels>
				<h3 class="text-base font-semibold text-ink-gray-9">Level summary</h3>
				<AuditLevelSummaryTable :levels="data.levels" :locations="data.locations" />
			</section>

			<section v-if="data.change_l1_l2.length" class="flex flex-col gap-2 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-3" data-audit-dashboard-change>
				<h3 class="text-base font-semibold text-ink-gray-9">Change from last month (L1 &amp; L2)</h3>
				<div class="grid gap-2 sm:grid-cols-2">
					<div v-for="location in data.change_l1_l2" :key="location.supplier" class="rounded-md border border-outline-gray-1 p-2.5" :data-audit-change-row="location.supplier">
						<p class="truncate text-sm font-medium text-ink-gray-9">{{ location.supplier_name || location.supplier }}</p>
						<p v-if="!location.previous_period" class="text-xs text-ink-gray-5">No previous audit</p>
						<div v-for="level in location.levels" :key="level.level_no" class="mt-1 flex items-center gap-2 text-sm tabular-nums" :data-audit-change-level="level.level_no">
							<span class="w-8 text-xs font-semibold text-ink-gray-6" :title="level.level_name">L{{ level.level_no }}</span>
							<span class="rounded-xs px-1.5 py-0.5 text-xs" :class="bandClass(level.previous)" data-audit-change-previous>{{ formatPercent(level.previous) }}</span>
							<Icon name="chevronRight" :size="12" class="text-ink-gray-4" />
							<span class="rounded-xs px-1.5 py-0.5 text-xs font-semibold" :class="bandClass(level.now)" data-audit-change-now>{{ formatPercent(level.now) }}</span>
							<span class="ml-auto text-xs whitespace-nowrap" :class="changeClass(level.change)" data-audit-change-delta>{{ formatChange(level.change) }}</span>
						</div>
					</div>
				</div>
			</section>

			<section class="flex flex-col gap-2 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-3" data-audit-dashboard-observations>
				<h3 class="text-base font-semibold text-ink-gray-9">Major observations</h3>
				<p v-if="!data.observations.length" class="text-sm text-ink-gray-5">No major observations against last month</p>
				<ul v-else class="divide-y divide-outline-gray-1">
					<li v-for="(observation, index) in data.observations" :key="index" class="flex items-start gap-2 py-2 text-sm text-ink-gray-8" :data-audit-observation="observation.tone">
						<Icon :name="OBSERVATION_ICONS[observation.tone] ?? 'info'" :size="16" class="mt-0.5 shrink-0" :class="OBSERVATION_CLASSES[observation.tone] ?? OBSERVATION_CLASSES.info" />
						<span>{{ observation.text }}</span>
					</li>
				</ul>
			</section>

			<section v-if="data.trend.months.length" class="flex flex-col gap-2 rounded-[14px] border border-outline-gray-2 bg-surface-cards p-3" data-audit-dashboard-trend>
				<h3 class="text-base font-semibold text-ink-gray-9">Last 6 months</h3>
				<div class="flex flex-wrap items-center gap-1.5 text-[11px] text-ink-gray-5" data-audit-trend-legend>
					<span>Bars top to bottom:</span>
					<span v-for="(level, index) in data.levels" :key="level.level_no" class="font-semibold text-ink-gray-6" :title="level.level_name">{{ levelLabel(index) }}</span>
					<span class="ml-1 inline-flex items-center gap-1"><span class="h-2 w-0.5 rounded-full bg-accent"></span>Current level</span>
					<span class="ml-1">Tap a month for exact %</span>
				</div>
				<div class="overflow-x-auto rounded-md border border-outline-gray-2">
					<table class="w-full text-center text-sm tabular-nums">
						<thead class="bg-surface-gray-1 text-xs font-semibold text-ink-gray-6">
							<tr>
								<th class="sticky left-0 z-10 w-[104px] max-w-[104px] min-w-[104px] bg-surface-gray-1 px-2 py-2 text-left">Location</th>
								<th v-for="month in data.trend.months" :key="month.name" class="w-[76px] max-w-[76px] min-w-[76px] px-1 py-2 whitespace-nowrap">{{ month.period }}</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-outline-gray-1">
							<tr v-for="location in data.trend.locations" :key="location.supplier" :data-audit-trend-row="location.supplier">
								<td class="sticky left-0 z-10 w-[104px] max-w-[104px] min-w-[104px] bg-surface-cards px-2 py-2 text-left text-xs leading-snug font-medium break-words whitespace-normal text-ink-gray-9">{{ location.supplier_name || location.supplier }}</td>
								<td v-for="(month, index) in location.months" :key="index" class="w-[76px] max-w-[76px] min-w-[76px] px-1 py-2 align-top">
									<button
										v-if="month"
										type="button"
										class="flex w-full flex-col items-center gap-1 rounded-md p-1 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
										:aria-expanded="openTrendCells.has(`${location.supplier}:${index}`)"
										data-audit-trend-cell
										@click="toggleTrendCell(`${location.supplier}:${index}`)"
									>
										<span class="flex items-center gap-1">
											<span class="rounded-xs px-1.5 py-0.5 text-xs font-semibold" :class="levelClass(month.current_level)" data-audit-trend-level>{{ formatCurrentLevelShort(month.current_level) }}</span>
											<span class="text-[11px] text-ink-gray-6" data-audit-trend-score>{{ formatPercent(month.score) }}</span>
										</span>
										<span class="flex flex-col items-center gap-0.5" data-audit-trend-bars>
											<span v-for="(percent, level) in month.percents ?? []" :key="level" class="flex items-center gap-0.5" :title="`${levelLabel(level)} ${formatPercent(percent)}`" :data-level="data.levels[level]?.level_no ?? level + 1" :data-current="isCurrentLevel(month, level) ? '' : undefined" data-audit-trend-bar>
												<span class="h-1 w-0.5 rounded-full" :class="isCurrentLevel(month, level) ? 'bg-accent' : ''"></span>
												<span class="h-1 w-14 overflow-hidden rounded-full bg-surface-gray-3">
													<span class="block h-full rounded-full" :class="PERCENT_BAR_CLASSES[getPercentBand(percent)]" :style="{ width: barWidth(percent) }" data-audit-trend-fill></span>
												</span>
											</span>
										</span>
										<span v-if="openTrendCells.has(`${location.supplier}:${index}`)" class="flex w-full flex-wrap justify-center gap-x-1 text-[10px] leading-tight whitespace-normal text-ink-gray-6" data-audit-trend-detail>
											<span v-for="(part, level) in trendDetailParts(month.percents)" :key="level" class="whitespace-nowrap">{{ part }}</span>
										</span>
									</button>
									<span v-else class="text-ink-gray-4" data-audit-trend-missing>–</span>
								</td>
							</tr>
						</tbody>
					</table>
				</div>
			</section>
		</template>
	</section>
</template>
