<script setup>
import { computed, ref, watch } from "vue"
import { getFinding, saveFinding } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Select from "@/components/ui/Select.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { formatDate, formatDatetime } from "@/components/list/format"
import { getStatusColor } from "@/config/status"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { hasPermission } from "@/permissions"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"
import { useToastStore } from "@/stores/toast"
import AuditComments from "./AuditComments.vue"
import AuditFindingFormDialog from "./AuditFindingFormDialog.vue"
import AuditPrintButton from "./AuditPrintButton.vue"
import { FINDING, FINDING_STATUSES, formatLakhs } from "./process"

/** One finding: every field, its PDF, and the comment thread. The auditor edits it and changes its status (with
 * the action taken); department staff read it and comment. */
const props = defineProps({ name: { type: String, required: true } })
const emit = defineEmits(["close", "changed"])
const toast = useToastStore()
const { data, isLoading, error, load } = useDetailLoader(getFinding, "Failed to load the finding")
const status = ref("")
const actionTaken = ref("")
const isBusy = ref(false)
const isEditing = ref(false)
const open = computed({ get: () => true, set: (value) => !value && emit("close") })
/** A closed finding (or process audit) takes no edits or comments from anyone. */
const isClosed = computed(() => data.value?.process_audit_status !== "Open" || data.value?.status === "Closed")
/** The DocPerms decide: the Auditor edits and closes a finding while it and its audit are open. */
const canEdit = computed(() => !isClosed.value && hasPermission({ doctype: FINDING, ptype: "write" }))
const facts = computed(() => [
	["Process", data.value.process_name || data.value.process],
	["Department", data.value.department],
	["Audit scope", data.value.audit_scope],
	["Revenue impact", formatLakhs(data.value.revenue_impact)],
	["Responsible persons", data.value.responsible_names],
	["Reporting head", data.value.reporting_head],
	["Due date", formatDate(data.value.due_date)],
	...(data.value.closed_on ? [["Closed", [formatDatetime(data.value.closed_on), data.value.closed_by_name || data.value.closed_by].filter(Boolean).join(" · ")]] : []),
])
/** The last fact spans the rest of its row: no empty cell (2 columns on phones, 3 from sm). */
const lastFactSpan = computed(() => `${facts.value.length % 2 ? "col-span-2" : ""} ${["sm:col-span-1", "sm:col-span-3", "sm:col-span-2"][facts.value.length % 3]}`)

/** The status form starts from the finding as first loaded; a live refresh keeps what the auditor is typing. */
let formFor = ""
watch(data, (finding) => {
	if (!finding || formFor === props.name) return
	formFor = props.name
	status.value = finding.status ?? ""
	actionTaken.value = finding.action_taken ?? ""
})
watch(() => props.name, (value) => value && load(value), { immediate: true })
/** A status change or comment elsewhere re-reads the finding in place. */
useDoctypeUpdates(FINDING, () => data.value && load(props.name, { refresh: true }))

async function saveStatus() {
	isBusy.value = true
	try {
		data.value = await saveFinding(data.value.process_audit, { status: status.value, action_taken: actionTaken.value.trim() }, props.name)
		toast.show({ title: "Status saved", tone: "success" })
		emit("changed")
	} catch (saveError) {
		toast.show({ title: saveError.message || "Failed to save the status", tone: "error" })
	} finally {
		isBusy.value = false
	}
}

function onComments({ comments }) {
	data.value = { ...data.value, comments }
	emit("changed")
}

function onSaved() {
	isEditing.value = false
	toast.show({ title: "Finding saved", tone: "success" })
	emit("changed")
	load(props.name, { refresh: true })
}
</script>

<template>
	<Dialog v-model:open="open" :title="data ? `Finding ${data.sno}` : 'Finding'" icon="flag" size="lg">
		<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
			<div class="h-[64px] rounded-lg bg-surface-gray-2" />
			<div class="h-[160px] rounded-lg bg-surface-gray-2" />
		</div>
		<div v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
			<p class="font-medium">Something went wrong</p>
			<p>{{ error }}</p>
		</div>
		<div v-else-if="data" class="flex flex-col gap-4" data-finding-detail>
			<div class="flex flex-col gap-2">
				<div class="flex flex-wrap items-center gap-2">
					<IndicatorPill :label="data.risk" :color="getStatusColor('EYP Audit Finding Risk', data.risk)" data-finding-risk />
					<IndicatorPill :label="data.status" :color="getStatusColor(FINDING, data.status)" data-finding-status />
					<IndicatorPill v-if="data.is_overdue" label="Overdue" color="red" data-finding-overdue />
				</div>
				<p class="text-base font-semibold text-ink-gray-9" data-finding-key-observation>{{ data.key_observation }}</p>
				<p v-if="data.detailed_observation" class="text-sm whitespace-pre-line text-ink-gray-7">{{ data.detailed_observation }}</p>
			</div>

			<div class="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-outline-gray-2 bg-outline-gray-2 sm:grid-cols-3">
				<div v-for="([label, value], index) in facts" :key="label" class="bg-surface-cards p-3" :class="index === facts.length - 1 && lastFactSpan" :data-finding-fact="label">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">{{ label }}</p>
					<p class="mt-0.5 text-sm font-semibold break-words text-ink-gray-9 tabular-nums">{{ value || "–" }}</p>
				</div>
			</div>

			<section v-if="!canEdit" class="flex flex-col gap-1">
				<h3 class="text-sm font-semibold text-ink-gray-9">Action taken</h3>
				<p class="text-sm whitespace-pre-line text-ink-gray-7" data-finding-action-taken>{{ data.action_taken || "No action taken yet." }}</p>
			</section>
			<section v-else class="flex flex-col gap-3 rounded-lg border border-outline-gray-2 p-3" data-finding-status-form>
				<h3 class="text-sm font-semibold text-ink-gray-9">Change status</h3>
				<Select v-model="status" label="Status" :options="FINDING_STATUSES" data-finding-status-select />
				<Textarea v-model="actionTaken" label="Action taken" rows="2" data-finding-action-input />
				<Button variant="solid" class="self-start" :loading="isBusy" data-finding-status-save @click="saveStatus">Save status</Button>
			</section>

			<section class="flex flex-col gap-2" data-finding-comments>
				<h3 class="flex items-center gap-1.5 text-sm font-semibold text-ink-gray-9"><Icon name="message" :size="14" />Comments</h3>
				<p v-if="!data.comments?.length" class="text-sm text-ink-gray-5">None yet.</p>
				<AuditComments :doctype="FINDING" :name="data.name" :comments="data.comments ?? []" :readonly="isClosed" @changed="onComments" />
			</section>
		</div>
		<template #actions>
			<AuditPrintButton v-if="data" :doctype="FINDING" :name="data.name" label="Download" />
			<Button v-if="canEdit" variant="outline" data-finding-edit @click="isEditing = true"><Icon name="pencil" :size="14" />Edit</Button>
			<Button variant="outline" @click="emit('close')">Close</Button>
		</template>
	</Dialog>
	<AuditFindingFormDialog v-if="isEditing && data" :process-audit="data.process_audit" :finding="data" @close="isEditing = false" @saved="onSaved" />
</template>
