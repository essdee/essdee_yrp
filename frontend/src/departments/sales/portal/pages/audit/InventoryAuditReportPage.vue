<script setup>
import { computed, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { getLocationReport } from "@/api/audit"
import AuditReportButton from "@/components/audit/AuditReportButton.vue"
import AuditSampleCount from "@/components/audit/AuditSampleCount.vue"
import { ANSWER_STATUSES, PERCENT_BAND_CLASSES, PERCENT_BAR_CLASSES, PERCENT_TEXT_CLASSES, SAMPLE_COUNT, formatPercent, getPercentBand } from "@/components/audit/audit"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { getStatusColor } from "@/config/status"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"

/** Audit > Inventory > a location's Physical Stock Verification report, mobile first: the same letter as the PDF
 * (summary, level %s, each level's checks and comments, the sample count, Before you leave with the signatures)
 * with Download PDF at the bottom. */
const NOT_AUDITED_PILL = "bg-surface-gray-1 text-ink-gray-6"
const route = useRoute()
const router = useRouter()
const name = computed(() => String(route.params.name ?? ""))
const supplier = computed(() => String(route.params.supplier ?? ""))
const key = computed(() => `${name.value}/${supplier.value}`)
const { data: report, isLoading, error, load } = useDetailLoader(() => getLocationReport(name.value, supplier.value), "Failed to load the report")

const locationName = computed(() => report.value?.supplier_name || supplier.value)
const auditorNames = computed(() => (report.value?.auditors ?? []).join(", "))
/** Before you leave: who signs, the audit person's name filled in. */
const signatures = computed(() => [
	{ key: "auditor", title: "Audit Person", name: auditorNames.value },
	{ key: "in-charge", title: "Store In-charge (acknowledged)", name: "" },
	{ key: "head", title: "Department Head (acknowledged)", name: "" },
])
const sections = computed(() => report.value?.sections ?? [])

/** A row's status pill: an answer status, or "Not audited" (muted, no icon). */
const getAnswerStatus = (status) => ANSWER_STATUSES.find((option) => option.value === status)

/** Back to where the report was opened from (the audit or the checklist); the checklist on a direct visit. */
function back() {
	if (window.history.state?.back) router.back()
	else router.push({ name: "inventory-audit-location", params: { name: name.value, supplier: supplier.value } })
}

watch(key, (value) => load(value), { immediate: true })
/** A sample count row changed (Frappe's own list_update over Socket.IO) reads the report again. */
useDoctypeUpdates(SAMPLE_COUNT, () => load(key.value, { refresh: true }))
</script>

<template>
	<section class="relative flex h-full min-h-0 flex-col overflow-hidden bg-canvas" data-audit-report-page>
		<header class="shrink-0 border-b border-outline-gray-1 bg-surface-cards px-3 py-2.5 shadow-sm">
			<div class="mx-auto flex max-w-3xl items-center gap-2">
				<Button variant="ghost" class="!px-2" aria-label="Back" data-audit-back @click="back"><Icon name="arrowLeft" :size="18" /></Button>
				<span class="grid size-9 shrink-0 place-items-center rounded-md bg-accent-soft text-accent" aria-hidden="true"><Icon name="fileText" :size="18" /></span>
				<div class="min-w-0 flex-1">
					<h1 class="truncate text-base leading-tight font-semibold text-ink-gray-9">Stock Verification Report</h1>
					<p class="truncate text-xs text-ink-gray-5" data-audit-report-subtitle>{{ locationName }}<template v-if="report?.period"> · {{ report.period }}</template></p>
				</div>
			</div>
		</header>

		<main class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
			<div class="mx-auto flex max-w-3xl flex-col gap-3">
				<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
					<div class="h-40 rounded-lg bg-surface-gray-2" />
					<div class="h-32 rounded-lg bg-surface-gray-2" />
					<div class="h-48 rounded-lg bg-surface-gray-2" />
				</div>
				<div v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
					<p class="font-medium">Something went wrong</p>
					<p>{{ error }}</p>
				</div>
				<template v-else-if="report">
					<article class="flex flex-col gap-3 rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-audit-report-summary>
						<div class="flex items-center justify-between gap-2">
							<p class="truncate text-xs text-ink-gray-5 tabular-nums" data-audit-report-ref>Ref. {{ report.ref_no }}</p>
							<IndicatorPill
								class="shrink-0"
								:label="report.status"
								:color="getStatusColor('EYP Inventory Audit Location', report.status)"
								data-audit-report-status
							/>
						</div>
						<dl class="grid grid-cols-2 gap-x-3 gap-y-2.5">
							<div class="min-w-0">
								<dt class="text-[11px] font-medium text-ink-gray-5 uppercase">Location</dt>
								<dd class="truncate text-sm font-semibold text-ink-gray-9" data-audit-report-location>{{ locationName }}</dd>
							</div>
							<div class="min-w-0">
								<dt class="text-[11px] font-medium text-ink-gray-5 uppercase">Month</dt>
								<dd class="truncate text-sm font-semibold text-ink-gray-9" data-audit-report-month>{{ report.month }}</dd>
							</div>
							<div class="min-w-0">
								<dt class="text-[11px] font-medium text-ink-gray-5 uppercase">Current level</dt>
								<dd class="mt-0.5">
									<span class="inline-flex min-w-8 justify-center rounded-xs bg-accent px-1.5 py-0.5 text-xs font-semibold text-ink-white" data-audit-report-current-level>{{ report.current_level_label }}</span>
								</dd>
							</div>
							<div class="min-w-0">
								<dt class="text-[11px] font-medium text-ink-gray-5 uppercase">Audited by</dt>
								<dd class="flex items-start gap-1 text-sm font-semibold text-ink-gray-9" data-audit-report-auditors>
									<Icon name="user" :size="14" class="mt-0.5 shrink-0 text-ink-gray-5" />
									<span class="min-w-0">{{ auditorNames || "Not assigned" }}</span>
								</dd>
							</div>
						</dl>
						<p v-if="report.not_audited_reason" class="flex items-start gap-1.5 rounded-md bg-surface-gray-1 px-2.5 py-2 text-xs text-ink-gray-7" data-audit-report-not-audited>
							<Icon name="ban" :size="14" class="shrink-0" /><span class="min-w-0">Not audited: {{ report.not_audited_reason }}</span>
						</p>
						<p class="text-sm text-ink-gray-7" data-audit-report-to>To the Head of {{ locationName }} — physical stock verification for {{ report.month }}.</p>
					</article>

					<article class="flex flex-col gap-2.5 rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-audit-report-levels>
						<h2 class="text-sm font-semibold text-ink-gray-9">Levels</h2>
						<div v-for="section in sections" :key="section.level_no" class="flex items-center gap-2.5" :data-audit-report-level-row="section.level_no">
							<span class="shrink-0 text-sm font-medium whitespace-nowrap text-ink-gray-8">L{{ section.level_no }} {{ section.level_name }}</span>
							<div class="h-2 min-w-12 flex-1 overflow-hidden rounded-full bg-surface-gray-2" role="progressbar" :aria-valuenow="section.percent ?? 0" aria-valuemin="0" aria-valuemax="100">
								<div class="h-full rounded-full" :class="PERCENT_BAR_CLASSES[getPercentBand(section.percent)]" :style="{ width: `${section.percent ?? 0}%` }" data-audit-report-bar />
							</div>
							<span class="w-10 shrink-0 text-right text-sm font-semibold tabular-nums" :class="PERCENT_TEXT_CLASSES[getPercentBand(section.percent)]" data-audit-report-level-percent>{{ formatPercent(section.percent) }}</span>
						</div>
						<p v-if="!sections.length" class="text-sm text-ink-gray-5">No levels in this audit</p>
					</article>

					<article
						v-for="section in sections"
						:key="section.level_no"
						class="flex flex-col gap-2.5 rounded-lg border border-outline-gray-2 bg-surface-cards p-3"
						:data-audit-report-section="section.level_no"
					>
						<header class="flex items-center justify-between gap-2">
							<h2 class="min-w-0 truncate text-sm font-semibold text-ink-gray-9">L{{ section.level_no }} · {{ section.level_name }}</h2>
							<span class="shrink-0 rounded-xs px-2 py-0.5 text-xs font-semibold tabular-nums" :class="PERCENT_BAND_CLASSES[getPercentBand(section.percent)]" data-audit-report-section-percent>{{ formatPercent(section.percent) }}</span>
						</header>
						<ul v-if="section.rows.length" class="flex flex-col divide-y divide-outline-gray-1">
							<li v-for="row in section.rows" :key="row.sno" class="flex items-start gap-2 py-2 first:pt-0 last:pb-0" :data-audit-report-row="row.sno">
								<span class="mt-0.5 shrink-0 rounded-xs bg-surface-gray-2 px-1.5 py-0.5 text-xs font-semibold text-ink-gray-7 tabular-nums">{{ row.sno }}</span>
								<div class="min-w-0 flex-1">
									<p class="text-sm font-semibold text-ink-gray-9" data-audit-report-question>{{ row.question }}</p>
									<p v-if="row.comments" class="mt-0.5 text-sm whitespace-pre-line text-ink-gray-6" data-audit-report-comments>{{ row.comments }}</p>
									<p v-if="row.references?.length" class="mt-0.5 flex items-center gap-1 text-xs text-ink-gray-5" data-audit-report-references>
										<Icon name="paperclip" :size="12" />{{ row.references.length }} {{ row.references.length === 1 ? "proof" : "proofs" }}
									</p>
								</div>
								<span class="inline-flex shrink-0 items-center gap-1 self-start rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap" :class="getAnswerStatus(row.status)?.pill ?? NOT_AUDITED_PILL" :data-audit-report-pill="row.status">
									<Icon v-if="getAnswerStatus(row.status)" :name="getAnswerStatus(row.status).icon" :size="12" />{{ row.status }}
								</span>
							</li>
						</ul>
						<p v-else class="text-sm text-ink-gray-5" data-audit-report-no-rows>
							Not audited.
						</p>
						<p
							v-if="section.remark"
							class="flex items-start gap-1.5 rounded-md bg-surface-gray-1 px-2.5 py-2 text-xs text-ink-gray-7"
							data-audit-report-remark
						>
							<Icon name="info" :size="14" class="shrink-0" />
							<span class="min-w-0">{{ section.remark }}</span>
						</p>
					</article>

					<AuditSampleCount v-if="!report.not_audited" :audit="name" :supplier="supplier" :rows="report.sample_counts ?? []" />

					<article class="flex flex-col gap-3 rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-audit-report-signatures>
						<div>
							<h2 class="text-sm font-semibold text-ink-gray-9">Before you leave</h2>
							<p class="text-xs text-ink-gray-5">Read the Not Done list back to them: no surprises later.</p>
						</div>
						<ul v-if="report.not_done?.length" class="flex list-disc flex-col gap-0.5 pl-5 text-sm text-ink-red-4" data-audit-report-not-done>
							<li v-for="item in report.not_done" :key="item">{{ item }}</li>
						</ul>
						<section v-for="signature in signatures" :key="signature.key" class="min-w-0" :data-audit-signature="signature.key">
							<p class="text-sm font-semibold text-ink-gray-9">{{ signature.title }}</p>
							<p
								v-for="field in ['Name', 'Signature', 'Date']"
								:key="field"
								class="mt-3 truncate border-b border-dashed border-outline-gray-3 pb-1 text-xs text-ink-gray-5"
								data-audit-signature-field
							>
								{{ field }}: <span v-if="field === 'Name' && signature.name" class="font-medium text-ink-gray-9">{{ signature.name }}</span>
							</p>
						</section>
					</article>
				</template>
			</div>
		</main>

		<footer v-if="report" class="sticky bottom-0 shrink-0 border-t border-outline-gray-1 bg-surface-cards px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
			<div class="mx-auto max-w-3xl">
				<AuditReportButton
					:audit="name"
					:supplier="supplier"
					:period="report.period"
					:location-name="report.supplier_name"
					label="Download PDF"
					variant="solid"
					block
					class="min-h-11"
					data-audit-report-download
				/>
			</div>
		</footer>
	</section>
</template>
