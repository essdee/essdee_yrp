<script setup>
import { computed, ref, watch } from "vue"
import { closeProcessAudit, getProcessAudit } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { formatDate, formatDatetime } from "@/components/list/format"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { getStatusColor } from "@/config/status"
import { hasPermission } from "@/permissions"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"
import { useToastStore } from "@/stores/toast"
import AuditFindingDetailDialog from "./AuditFindingDetailDialog.vue"
import AuditFindingFormDialog from "./AuditFindingFormDialog.vue"
import AuditPrintButton from "./AuditPrintButton.vue"
import { FINDING, PROCESS_AUDIT, formatLakhs } from "./process"

/** Audit > Process detail: the process, department, period and status, the finding counts and the findings as
 * cards. The auditor adds findings and closes the audit; a finding opens its own dialog (comments, status). */
const emit = defineEmits(["changed"])
const toast = useToastStore()
const { name, isOpen, close } = useRouteDocument()
const { data, isLoading, error, load } = useDetailLoader(getProcessAudit, "Failed to load the process audit")
/** The DocPerms decide: the Auditor adds findings and closes the audit while it is open. */
const isAuditOpen = computed(() => data.value?.status === "Open")
const canAddFinding = computed(() => isAuditOpen.value && hasPermission({ doctype: FINDING, ptype: "create" }))
const canClose = computed(() => isAuditOpen.value && hasPermission({ doctype: PROCESS_AUDIT, ptype: "write" }))
const isAdding = ref(false)
const isConfirming = ref(false)
const isBusy = ref(false)
/** The finding whose dialog is open. */
const openFinding = ref("")
/** Each date stays on one line; a narrow header wraps only between them. */
const period = computed(() => [formatDate(data.value?.from_date), formatDate(data.value?.to_date)].filter(Boolean))
const counts = computed(() => {
	const values = data.value?.counts ?? {}
	return [
		["all", "All", values.all ?? 0],
		["pending", "Pending", values.pending ?? 0],
		["overdue", "Overdue", values.overdue ?? 0],
		["closed", "Closed", values.closed ?? 0],
		["revenue_at_risk", "Revenue at risk", formatLakhs(values.revenue_at_risk)],
	]
})
/** The server refuses to close an audit with open findings. */
const hasPending = computed(() => Boolean(data.value?.counts?.pending))
const nextSno = computed(() => Math.max(0, ...(data.value?.findings ?? []).map((finding) => Number(finding.sno) || 0)) + 1)

watch(name, (value) => {
	openFinding.value = ""
	if (value) load(value)
}, { immediate: true })

const refresh = () => {
	if (isOpen.value && name.value && data.value) load(name.value, { refresh: true })
}
/** A finding or the audit changed elsewhere re-reads the open audit in place. */
useDoctypeUpdates(PROCESS_AUDIT, refresh)
useDoctypeUpdates(FINDING, refresh)

async function confirmClose() {
	isBusy.value = true
	try {
		data.value = await closeProcessAudit(name.value)
		isConfirming.value = false
		toast.show({ title: "Process audit closed", tone: "success" })
		emit("changed")
	} catch {
		// the call has shown its toast
	} finally {
		isBusy.value = false
	}
}

function onAdded() {
	isAdding.value = false
	toast.show({ title: "Finding added", tone: "success" })
	emit("changed")
	refresh()
}
</script>

<template>
	<Dialog v-model:open="isOpen" :title="data ? `Process Audit · ${data.process_name || data.process}` : 'Process Audit'" icon="shieldCheck" size="lg">
		<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
			<div class="h-[64px] rounded-lg bg-surface-gray-2" />
			<div class="h-[160px] rounded-lg bg-surface-gray-2" />
		</div>
		<div v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
			<p class="font-medium">Something went wrong</p>
			<p>{{ error }}</p>
		</div>
		<div v-else-if="data" class="flex flex-col gap-4" data-process-audit-detail>
			<div class="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-outline-gray-2 bg-outline-gray-2 sm:grid-cols-4">
				<div class="bg-surface-cards p-3">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Process</p>
					<p class="mt-0.5 text-sm font-semibold text-ink-gray-9">{{ data.process_name || data.process }}</p>
				</div>
				<div class="bg-surface-cards p-3">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Department</p>
					<p class="mt-0.5 text-sm font-semibold text-ink-gray-9">{{ data.department }}</p>
				</div>
				<div class="bg-surface-cards p-3">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Period</p>
					<p class="mt-0.5 text-sm font-semibold text-ink-gray-9 tabular-nums" data-process-audit-period>
						<template v-for="(date, index) in period" :key="index"><template v-if="index"> – </template><span class="whitespace-nowrap">{{ date }}</span></template>
					</p>
				</div>
				<div class="bg-surface-cards p-3">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Status</p>
					<IndicatorPill class="mt-1" :label="data.status" :color="getStatusColor(PROCESS_AUDIT, data.status)" data-process-audit-status />
				</div>
			</div>
			<p v-if="data.closed_on" class="text-xs text-ink-gray-5">Closed {{ formatDatetime(data.closed_on) }}<template v-if="data.closed_by_name || data.closed_by"> by {{ data.closed_by_name || data.closed_by }}</template></p>

			<div class="grid grid-cols-2 gap-2 sm:grid-cols-5" data-process-audit-counts>
				<div v-for="[key, label, value] in counts" :key="key" class="rounded-lg border border-outline-gray-2 bg-surface-cards p-2.5" :class="key === 'revenue_at_risk' && 'col-span-2 sm:col-span-1'" :data-process-audit-count="key">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">{{ label }}</p>
					<p class="text-lg font-semibold text-ink-gray-9 tabular-nums">{{ value }}</p>
				</div>
			</div>

			<div class="flex flex-wrap items-start gap-2">
				<Button v-if="canAddFinding" variant="solid" data-process-audit-add-finding @click="isAdding = true"><Icon name="plus" :size="14" />Add Finding</Button>
				<div v-if="canClose" class="flex flex-col gap-1">
					<Button variant="outline" :disabled="isBusy || hasPending" :title="hasPending ? 'Close all findings first' : undefined" data-process-audit-close @click="isConfirming = true"><Icon name="lock" :size="14" />Close Process Audit</Button>
					<p v-if="hasPending" class="text-xs text-ink-gray-5" data-process-audit-close-hint>Close all findings first</p>
				</div>
				<AuditPrintButton :doctype="PROCESS_AUDIT" :name="data.name" data-process-audit-download />
			</div>

			<section class="flex flex-col gap-2" data-process-audit-findings>
				<h3 class="text-base font-semibold text-ink-gray-9">Findings</h3>
				<p v-if="!data.findings?.length" class="text-sm text-ink-gray-5">No findings yet</p>
				<ul class="flex flex-col gap-2">
					<li
						v-for="finding in data.findings"
						:key="finding.name"
						class="flex cursor-pointer flex-col gap-1.5 rounded-lg border border-outline-gray-2 bg-surface-white p-3 hover:border-outline-gray-4 active:bg-surface-gray-1"
						role="button"
						tabindex="0"
						:data-process-audit-finding="finding.name"
						@click="openFinding = finding.name"
						@keydown.enter="openFinding = finding.name"
					>
						<div class="flex items-start gap-2">
							<span class="grid size-7 shrink-0 place-items-center rounded-md bg-surface-gray-2 text-xs font-bold text-ink-gray-8 tabular-nums">{{ finding.sno }}</span>
							<p class="min-w-0 flex-1 text-sm font-medium text-ink-gray-9">{{ finding.key_observation }}</p>
							<Icon name="chevronRight" :size="18" class="shrink-0 text-ink-gray-5" />
						</div>
						<div class="flex flex-wrap items-center gap-1.5 pl-9">
							<IndicatorPill :label="finding.risk" :color="getStatusColor('EYP Audit Finding Risk', finding.risk)" data-finding-risk />
							<IndicatorPill :label="finding.status" :color="getStatusColor(FINDING, finding.status)" data-finding-status />
							<IndicatorPill v-if="finding.is_overdue" label="Overdue" color="red" data-finding-overdue />
						</div>
						<p class="flex flex-wrap gap-x-3 gap-y-0.5 pl-9 text-xs text-ink-gray-6 tabular-nums">
							<span v-if="finding.due_date"><Icon name="calendar" :size="12" class="mr-0.5 inline align-[-2px]" />Due {{ formatDate(finding.due_date) }}</span>
							<span>{{ formatLakhs(finding.revenue_impact) }}</span>
							<span v-if="finding.responsible_names"><Icon name="user" :size="12" class="mr-0.5 inline align-[-2px]" />{{ finding.responsible_names }}</span>
						</p>
					</li>
				</ul>
			</section>
		</div>
		<template #actions>
			<Button variant="outline" @click="close">Close</Button>
		</template>
	</Dialog>
	<AuditFindingFormDialog v-if="isAdding && data" :process-audit="data.name" :next-sno="nextSno" @close="isAdding = false" @saved="onAdded" />
	<AuditFindingDetailDialog v-if="openFinding" :name="openFinding" @close="openFinding = ''" @changed="refresh" />
	<Dialog :open="isConfirming" title="Close Process Audit" size="sm" @update:open="(value) => !value && (isConfirming = false)">
		<p class="text-sm text-ink-gray-7" data-process-audit-confirm-message>Close this process audit? No more findings can be added.</p>
		<template #actions>
			<Button variant="outline" :disabled="isBusy" @click="isConfirming = false">Cancel</Button>
			<Button variant="solid" :loading="isBusy" data-process-audit-confirm @click="confirmClose">Close Process Audit</Button>
		</template>
	</Dialog>
</template>
