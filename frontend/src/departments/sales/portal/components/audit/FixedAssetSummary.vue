<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import { downloadFixedAssets } from "@/api/audit"
import { formatCurrency } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { useFixedAssetsStore } from "@/stores/fixed-assets"

/** Audit > Asset Summary: server SQL GROUP BY KPIs, Asset Type breakdown and ERPNext Location breakdown.
 * Clicking any type or location row opens the Asset Register pre-filtered to that slice. Live via Socket.IO. */
const router = useRouter()
const store = useFixedAssetsStore()
const isExportingExcel = ref(false)
let unsubscribe = null

const totals = computed(() => store.summary?.totals ?? null)
const byType = computed(() => store.summary?.by_type ?? [])
const byLocation = computed(() => store.summary?.by_location ?? [])
const hasValue = computed(() => totals.value != null && "total_value" in totals.value)

function openRegisterFilter(filter) {
	router.push({
		name: "audit",
		query: {
			tab: "asset-register",
			...filter,
		},
	})
}

async function exportExcel() {
	isExportingExcel.value = true
	try {
		await downloadFixedAssets({ filters: [] })
	} finally {
		isExportingExcel.value = false
	}
}

onMounted(() => {
	store.loadSummary()
	unsubscribe = store.subscribeRealtime(() => store.loadSummary({ refresh: true }))
})

onBeforeUnmount(() => {
	unsubscribe?.()
})
</script>

<template>
	<div class="flex flex-col gap-4 p-3 sm:p-4" data-fixed-asset-summary>
		<div class="flex flex-wrap items-center justify-between gap-2">
			<div>
				<h2 class="text-base font-semibold text-ink-gray-9">Fixed Asset Summary</h2>
				<p class="text-xs text-ink-gray-5">Tap any asset type or location to open the filtered register.</p>
			</div>
			<div class="flex flex-wrap items-center gap-2">
				<Button variant="outline" :disabled="store.summaryLoading" data-summary-refresh @click="store.loadSummary({ refresh: true })">
					<Icon name="refresh" :size="14" />Refresh
				</Button>
				<Button variant="solid" :loading="isExportingExcel" data-summary-export-excel @click="exportExcel">
					<Icon name="fileSpreadsheet" :size="14" />Export Excel
				</Button>
			</div>
		</div>

		<div v-if="store.summaryLoading && !totals" class="flex items-center justify-center gap-2 py-12 text-sm text-ink-gray-5">
			<Spinner :size="18" />Loading summary…
		</div>
		<div v-else-if="store.summaryError && !totals" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
			<p class="font-medium">Failed to load summary</p>
			<p>{{ store.summaryError }}</p>
		</div>
		<template v-else-if="totals">
			<div class="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6" data-summary-kpis>
				<div class="rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-kpi="total_assets">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Total Assets</p>
					<p class="mt-1 text-xl font-semibold text-ink-gray-9 tabular-nums">{{ totals.total_assets }}</p>
				</div>
				<div class="rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-kpi="total_qty">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Total Qty</p>
					<p class="mt-1 text-xl font-semibold text-ink-gray-9 tabular-nums">{{ totals.total_qty }}</p>
				</div>
				<button type="button" class="rounded-lg border border-outline-gray-2 bg-surface-cards p-3 text-left hover:border-outline-gray-4" data-kpi="active_count" @click="openRegisterFilter({ asset_status: 'Active' })">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Active</p>
					<p class="mt-1 text-xl font-semibold text-ink-green-3 tabular-nums">{{ totals.active_count }}</p>
				</button>
				<button type="button" class="rounded-lg border border-outline-gray-2 bg-surface-cards p-3 text-left hover:border-outline-gray-4" data-kpi="in_transit_count" @click="openRegisterFilter({ asset_status: 'In Transit' })">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">In Transit</p>
					<p class="mt-1 text-xl font-semibold text-ink-amber-3 tabular-nums">{{ totals.in_transit_count }}</p>
				</button>
				<button type="button" class="rounded-lg border border-outline-gray-2 bg-surface-cards p-3 text-left hover:border-outline-gray-4" data-kpi="disposed_count" @click="openRegisterFilter({ asset_status: 'Disposed' })">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Disposed</p>
					<p class="mt-1 text-xl font-semibold text-ink-gray-7 tabular-nums">{{ totals.disposed_count }}</p>
				</button>
				<div v-if="hasValue" class="rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-kpi="total_value">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Book Value</p>
					<p class="mt-1 text-lg font-semibold text-ink-gray-9 tabular-nums">{{ formatCurrency(totals.total_value) }}</p>
				</div>
				<button v-else type="button" class="rounded-lg border border-outline-gray-2 bg-surface-cards p-3 text-left hover:border-outline-gray-4" data-kpi="new_code_count" @click="openRegisterFilter({ mapping_status: 'New Code' })">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">New Codes</p>
					<p class="mt-1 text-xl font-semibold text-ink-gray-9 tabular-nums">{{ totals.new_code_count }}</p>
				</button>
			</div>

			<div class="grid grid-cols-1 gap-4 lg:grid-cols-2">
				<section class="rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-summary-by-type>
					<h3 class="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink-gray-9">
						<Icon name="tag" :size="15" class="text-ink-gray-5" />By Asset Type
					</h3>
					<p v-if="!byType.length" class="py-4 text-sm text-ink-gray-5">No active assets yet.</p>
					<div v-else class="overflow-x-auto">
						<table class="w-full text-sm tabular-nums">
							<thead>
								<tr class="border-b border-outline-gray-2 text-left text-[11px] text-ink-gray-5 uppercase">
									<th class="py-1.5 pr-2 font-medium">Asset Type</th>
									<th class="px-2 py-1.5 text-right font-medium">Assets</th>
									<th class="px-2 py-1.5 text-right font-medium">Qty</th>
									<th v-if="hasValue" class="pl-2 py-1.5 text-right font-medium">Value</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-outline-gray-1">
								<tr
									v-for="row in byType"
									:key="row.asset_type"
									class="cursor-pointer hover:bg-surface-gray-1"
									:data-summary-type-row="row.asset_type"
									@click="row.asset_type !== 'Unassigned' && openRegisterFilter({ asset_type: row.asset_type })"
								>
									<td class="py-2 pr-2 font-medium text-ink-gray-9">{{ row.asset_type }}</td>
									<td class="px-2 py-2 text-right text-ink-gray-8">{{ row.count }}</td>
									<td class="px-2 py-2 text-right text-ink-gray-8">{{ row.qty }}</td>
									<td v-if="hasValue" class="pl-2 py-2 text-right text-ink-gray-8">{{ formatCurrency(row.value) }}</td>
								</tr>
							</tbody>
						</table>
					</div>
				</section>

				<section class="rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-summary-by-location>
					<h3 class="mb-2 flex items-center gap-1.5 text-sm font-semibold text-ink-gray-9">
						<Icon name="mapPin" :size="15" class="text-ink-gray-5" />By Location
					</h3>
					<p v-if="!byLocation.length" class="py-4 text-sm text-ink-gray-5">No active assets yet.</p>
					<div v-else class="overflow-x-auto">
						<table class="w-full text-sm tabular-nums">
							<thead>
								<tr class="border-b border-outline-gray-2 text-left text-[11px] text-ink-gray-5 uppercase">
									<th class="py-1.5 pr-2 font-medium">Location</th>
									<th class="px-2 py-1.5 text-right font-medium">Assets</th>
									<th class="px-2 py-1.5 text-right font-medium">Qty</th>
									<th v-if="hasValue" class="pl-2 py-1.5 text-right font-medium">Value</th>
								</tr>
							</thead>
							<tbody class="divide-y divide-outline-gray-1">
								<tr
									v-for="row in byLocation"
									:key="row.location"
									class="cursor-pointer hover:bg-surface-gray-1"
									:data-summary-location-row="row.location"
									@click="openRegisterFilter({ location: row.location })"
								>
									<td class="py-2 pr-2">
										<p class="font-medium text-ink-gray-9">{{ row.location }}</p>
										<p v-if="row.parent_location" class="text-xs text-ink-gray-5">{{ row.parent_location }}</p>
									</td>
									<td class="px-2 py-2 text-right text-ink-gray-8">{{ row.count }}</td>
									<td class="px-2 py-2 text-right text-ink-gray-8">{{ row.qty }}</td>
									<td v-if="hasValue" class="pl-2 py-2 text-right text-ink-gray-8">{{ formatCurrency(row.value) }}</td>
								</tr>
							</tbody>
						</table>
					</div>
				</section>
			</div>
		</template>
	</div>
</template>
