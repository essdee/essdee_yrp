<script setup>
import { computed, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { getAssetVerificationReport } from "@/api/audit"
import { ASSET_VERIFICATION } from "@/components/audit/fixed-assets"
import { formatCurrency, formatDate } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { getStatusColor } from "@/config/status"

/** Audit > Fixed Assets > Report: counts per location, then the Not Found and the Moved assets with their value,
 * vendor and invoice (an office report), with signature lines for the Auditor and the Accounts Manager. Print uses
 * the browser's print. */
const COUNTS = [
	["total", "Assets"],
	["found", "Found"],
	["not_found", "Not found"],
	["moved", "Moved"],
	["damaged_scrap", "Damaged"],
	["pending", "Pending"],
]
const route = useRoute()
const router = useRouter()
const name = computed(() => String(route.params.name ?? ""))
const { data: report, isLoading, error, load } = useDetailLoader(getAssetVerificationReport, "Failed to load the report")
const sections = computed(() => [
	{ key: "not_found", title: "Not found", rows: report.value?.not_found ?? [] },
	{ key: "moved", title: "Moved", rows: report.value?.moved ?? [] },
	{ key: "damaged_scrap", title: "Damaged / Scrap", rows: report.value?.damaged_scrap ?? [] },
])
const hasValueColumns = computed(() => sections.value.some((section) => section.rows.some((row) => "asset_value" in row)))
const formatValue = (value) => (value ? formatCurrency(value) : "–")

function back() {
	if (window.history.state?.back) router.back()
	else router.push({ name: "asset-verifications-detail", params: { name: name.value }, query: { tab: "fixed-assets" } })
}

const print = () => window.print()

watch(name, (value) => value && load(value), { immediate: true })
</script>

<template>
	<section class="relative flex h-full min-h-0 flex-col overflow-hidden bg-canvas print:block print:h-auto print:overflow-visible" data-fixed-asset-report-page>
		<header class="shrink-0 border-b border-outline-gray-1 bg-surface-cards px-3 py-2.5 shadow-sm print:hidden">
			<div class="mx-auto flex max-w-4xl items-center gap-2">
				<Button variant="ghost" class="!px-2" aria-label="Back" data-fixed-asset-back @click="back"><Icon name="arrowLeft" :size="18" /></Button>
				<span class="grid size-9 shrink-0 place-items-center rounded-md bg-accent-soft text-accent" aria-hidden="true"><Icon name="fileText" :size="18" /></span>
				<div class="min-w-0 flex-1">
					<h1 class="truncate text-base leading-tight font-semibold text-ink-gray-9">Fixed Asset Verification Report</h1>
					<p class="truncate text-xs text-ink-gray-5">{{ report?.title }}</p>
				</div>
			</div>
		</header>

		<main class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 print:overflow-visible">
			<div class="mx-auto flex max-w-4xl flex-col gap-3">
				<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
					<div class="h-32 rounded-lg bg-surface-gray-2" />
					<div class="h-48 rounded-lg bg-surface-gray-2" />
				</div>
				<div v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
					<p class="font-medium">Something went wrong</p>
					<p>{{ error }}</p>
				</div>
				<template v-else-if="report">
					<article class="flex flex-col gap-2 rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-fixed-asset-report-summary>
						<div class="flex items-center justify-between gap-2">
							<h2 class="text-sm font-semibold text-ink-gray-9">{{ report.title }} · {{ formatDate(report.verification_date) }}</h2>
							<IndicatorPill :label="report.status" :color="getStatusColor(ASSET_VERIFICATION, report.status)" data-fixed-asset-report-status />
						</div>
						<div class="overflow-x-auto">
							<table class="w-full text-sm tabular-nums">
								<thead>
									<tr class="text-left text-[11px] text-ink-gray-5 uppercase">
										<th class="py-1 pr-2 font-medium">Location</th>
										<th v-for="[key, label] in COUNTS" :key="key" class="px-2 py-1 text-right font-medium">{{ label }}</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-outline-gray-1">
									<tr v-for="row in report.locations" :key="row.location" :data-fixed-asset-report-location="row.location">
										<td class="py-1.5 pr-2 font-medium text-ink-gray-9">{{ row.location }}</td>
										<td v-for="[key] in COUNTS" :key="key" class="px-2 py-1.5 text-right text-ink-gray-8" :data-count="key">{{ row[key] }}</td>
									</tr>
								</tbody>
							</table>
						</div>
					</article>

					<article v-for="section in sections" :key="section.key" class="flex flex-col gap-2 rounded-lg border border-outline-gray-2 bg-surface-cards p-3" :data-fixed-asset-report-section="section.key">
						<h2 class="text-sm font-semibold text-ink-gray-9">{{ section.title }} ({{ section.rows.length }})</h2>
						<div v-if="section.rows.length" class="overflow-x-auto">
							<table class="w-full text-xs">
								<thead>
									<tr class="text-left text-[11px] text-ink-gray-5 uppercase">
										<th class="py-1 pr-2 font-medium">Asset</th>
										<th class="px-2 py-1 font-medium">Location</th>
										<th class="px-2 py-1 text-right font-medium">Qty</th>
										<th v-if="hasValueColumns" class="px-2 py-1 text-right font-medium">Value</th>
										<th v-if="hasValueColumns" class="px-2 py-1 font-medium">Vendor</th>
										<th v-if="hasValueColumns" class="px-2 py-1 font-medium">Invoice</th>
										<th class="px-2 py-1 font-medium">Remark</th>
									</tr>
								</thead>
								<tbody class="divide-y divide-outline-gray-1 align-top">
									<tr v-for="row in section.rows" :key="row.asset_code" :data-fixed-asset-report-row="row.asset_code">
										<td class="py-1.5 pr-2">
											<p class="font-semibold text-ink-gray-9">{{ row.asset_code }}</p>
											<p class="text-ink-gray-7">{{ row.asset_name }}</p>
											<p v-if="row.make || row.model || row.serial_no" class="text-ink-gray-5">{{ [row.make, row.model, row.serial_no].filter(Boolean).join(" · ") }}</p>
										</td>
										<td class="px-2 py-1.5 text-ink-gray-8">{{ row.location }}<template v-if="row.new_location"> → {{ row.new_location }}</template></td>
										<td class="px-2 py-1.5 text-right text-ink-gray-8 tabular-nums">{{ row.found_qty ?? 0 }}/{{ row.qty ?? 1 }}</td>
										<td v-if="hasValueColumns" class="px-2 py-1.5 text-right text-ink-gray-8 tabular-nums" data-fixed-asset-report-value>{{ formatValue(row.asset_value) }}</td>
										<td v-if="hasValueColumns" class="px-2 py-1.5 text-ink-gray-8">{{ row.vendor || "–" }}</td>
										<td v-if="hasValueColumns" class="px-2 py-1.5 text-ink-gray-8">{{ row.invoice_no || "–" }}<template v-if="row.invoice_date"><br />{{ formatDate(row.invoice_date) }}</template></td>
										<td class="px-2 py-1.5 text-ink-gray-7">{{ row.remark }}</td>
									</tr>
								</tbody>
							</table>
						</div>
						<p v-else class="text-sm text-ink-gray-5">None</p>
					</article>

					<article class="grid grid-cols-1 gap-5 rounded-lg border border-outline-gray-2 bg-surface-cards p-3 sm:grid-cols-2 print:grid-cols-2" data-fixed-asset-report-signatures>
						<section v-for="role in ['Auditor', 'Accounts Manager']" :key="role" class="min-w-0" :data-fixed-asset-signature="role">
							<p class="text-sm font-semibold text-ink-gray-9">{{ role }}</p>
							<div class="mt-7 border-t border-dashed border-outline-gray-4 pt-1.5" data-signature-line />
							<p class="mt-2 border-b border-dashed border-outline-gray-3 pb-1 text-xs text-ink-gray-5">Name:</p>
							<p class="mt-2 border-b border-dashed border-outline-gray-3 pb-1 text-xs text-ink-gray-5">Date:</p>
						</section>
					</article>
				</template>
			</div>
		</main>

		<footer v-if="report" class="sticky bottom-0 shrink-0 border-t border-outline-gray-1 bg-surface-cards px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] print:hidden">
			<div class="mx-auto flex max-w-4xl">
				<Button variant="solid" block class="min-h-11" data-fixed-asset-report-print @click="print"><Icon name="printer" :size="16" />Print</Button>
			</div>
		</footer>
	</section>
</template>
