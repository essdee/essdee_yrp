<script setup>
import { computed, ref, watch } from "vue"
import { getInventoryAuditSummary } from "@/api/audit"
import Spinner from "@/components/ui/Spinner.vue"
import AuditLevelSummaryTable from "./AuditLevelSummaryTable.vue"
import { PERCENT_BAND_CLASSES, formatCurrentLevel, formatPercent, getPercentBand } from "./audit"

/** Inventory audit > Summary (the department summary): the level summary of each location, then each location's
 * last six audits (a Not Audited location has no entry in them). */
const props = defineProps({ audit: { type: String, required: true } })
const summary = ref(null)
const isLoading = ref(false)
const error = ref("")
const bandClass = (percent) => PERCENT_BAND_CLASSES[getPercentBand(percent)]
const history = computed(() => summary.value?.history ?? [])

async function load() {
	isLoading.value = true
	error.value = ""
	try {
		summary.value = await getInventoryAuditSummary(props.audit)
	} catch (loadError) {
		error.value = loadError.message || "Failed to load the summary"
	} finally {
		isLoading.value = false
	}
}

watch(() => props.audit, load, { immediate: true })
</script>

<template>
	<div class="flex flex-col gap-4" data-audit-summary>
		<p v-if="isLoading && !summary" class="flex items-center justify-center gap-2 py-8 text-sm text-ink-gray-5"><Spinner :size="16" />Loading summary…</p>
		<p v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-3 text-sm text-ink-red-4" role="alert">{{ error }}</p>
		<template v-else-if="summary">
			<section class="flex flex-col gap-2">
				<h3 class="text-base font-semibold text-ink-gray-9">Level summary · {{ summary.period }}</h3>
				<p class="text-xs text-ink-gray-5">Complete = 1, Partial = ½, Not Done = 0, N/A left out. Overall score = average of every level. Rank compares the locations of this audit.</p>
				<AuditLevelSummaryTable :levels="summary.levels" :locations="summary.locations" />
			</section>

			<section v-if="history.length" class="flex flex-col gap-2" data-audit-history>
				<h3 class="text-base font-semibold text-ink-gray-9">Last 6 audits</h3>
				<div v-for="location in history" :key="location.supplier" class="overflow-x-auto rounded-md border border-outline-gray-2" :data-audit-history-row="location.supplier">
					<table class="w-full min-w-[20rem] text-center text-sm tabular-nums">
						<thead class="bg-surface-gray-1 text-xs font-semibold text-ink-gray-6">
							<tr>
								<th class="px-3 py-2 text-left">{{ location.supplier_name || location.supplier }}</th>
								<th v-for="month in location.months" :key="month.period" class="px-2 py-2 whitespace-nowrap">{{ month.period }}</th>
							</tr>
						</thead>
						<tbody class="divide-y divide-outline-gray-1">
							<tr>
								<td class="px-3 py-1.5 text-left text-ink-gray-6">Current level</td>
								<td v-for="month in location.months" :key="month.period" class="px-2 py-1.5 font-semibold">
									{{ formatCurrentLevel(month.current_level) }}
								</td>
							</tr>
							<tr>
								<td class="px-3 py-1.5 text-left text-ink-gray-6">Score</td>
								<td v-for="month in location.months" :key="month.period" class="px-2 py-1.5" :class="bandClass(month.score)">{{ formatPercent(month.score) }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</section>
		</template>
	</div>
</template>
