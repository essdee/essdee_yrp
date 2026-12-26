<script setup>
import { computed, ref, watch } from "vue"
import { useRouter } from "vue-router"
import { closeInventoryAudit, getInventoryAudit, markLocationNotAudited, removeLocation, reopenLocation, startInventoryAudit } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { getStatusColor } from "@/config/status"
import { formatDatetime } from "@/components/list/format"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"
import { useToastStore } from "@/stores/toast"
import AuditAddLocationDialog from "./AuditAddLocationDialog.vue"
import AuditReasonDialog from "./AuditReasonDialog.vue"
import AuditReportButton from "./AuditReportButton.vue"
import AuditStaffPickerDialog from "./AuditStaffPickerDialog.vue"
import InventoryAuditSummary from "./InventoryAuditSummary.vue"
import { NOT_AUDITED, formatCurrentLevel, formatPercent, getAssigneeNames } from "./audit"

/** Audit > Inventory detail: the period, status and locations with their staff. Before the start an Accounts
 * Manager adds a location, assigns staff to one or removes it; Start Audit snapshots the checklist, a location opens
 * its checklist page. While the audit runs a manager can mark an open location Not Audited (with a reason) and a
 * manager can reopen it (the Auditor only a Closed location, on its page); Close Audit needs every location closed or not audited. Summary shows the level %s and the last six audits. */
const STARTED = new Set(["Audit Started", "Audit Closed"])
const emit = defineEmits(["changed"])
const toast = useToastStore()
const router = useRouter()
const { name, isOpen, close } = useRouteDocument()
const { data, isLoading, error, load } = useDetailLoader(getInventoryAudit, "Failed to load the inventory audit")
const isStarted = computed(() => STARTED.has(data.value?.status))
const DONE = new Set(["Closed", NOT_AUDITED])
const view = ref("locations")
const picking = ref(null)
const removing = ref(null)
const isAdding = ref(false)
/** { kind: "not-audited" | "reopen", location } while its reason dialog is open. */
const reasoning = ref(null)
/** "start" or "close" while its confirmation is open. */
const confirming = ref("")
const isBusy = ref(false)
const facts = computed(() => [
	["Period", data.value.period],
	isStarted.value
		? ["Locations done", `${data.value.locations?.filter((location) => DONE.has(location.status)).length ?? 0}/${data.value.locations?.length ?? 0}`]
		: ["Locations", `${data.value.assigned_location_count ?? 0}/${data.value.location_count ?? 0} assigned`],
	...(data.value.started_on ? [["Started On", formatDatetime(data.value.started_on)]] : []),
	...(data.value.closed_on ? [["Closed On", formatDatetime(data.value.closed_on)]] : []),
])
const CONFIRM = {
	start: {
		title: "Start Audit",
		message: "Start this audit? The current checklist is copied to every location, and locations and staff can no longer be changed.",
		label: "Start Audit",
		done: "Audit started",
	},
	close: {
		title: "Close Audit",
		message: "Close this audit? Every location is closed or not audited; the audit becomes read only.",
		label: "Close Audit",
		done: "Audit closed",
	},
}
const REASON = {
	"not-audited": {
		title: "Mark Not Audited",
		message: (place) => `Mark ${place} as not audited? It gets no score; its staff can no longer change the checklist until it is reopened.`,
		label: "Mark not audited",
		variant: "danger",
		placeholder: "Why could this location not be audited?",
		action: markLocationNotAudited,
		done: "Location marked not audited",
	},
	reopen: {
		title: "Reopen Location",
		message: (place) => `Reopen ${place}? Its staff can change the checklist again until it is closed.`,
		label: "Reopen",
		variant: "solid",
		placeholder: "Why is this location reopened?",
		action: reopenLocation,
		done: "Location reopened",
	},
}
const reasonConfig = computed(() => (reasoning.value ? REASON[reasoning.value.kind] : null))
const placeName = (location) => location?.supplier_name || location?.supplier || ""

watch(name, (value) => {
	view.value = "locations"
	if (value) load(value)
}, { immediate: true })

/** Another manager's start, close or location change re-reads the open audit in place. */
useDoctypeUpdates("EYP Inventory Audit", () => {
	if (isOpen.value && name.value && data.value) load(name.value, { refresh: true })
})

function onSaved(audit) {
	data.value = audit
	picking.value = null
	toast.show({ title: "Staff assigned", tone: "success" })
	emit("changed")
}

async function run(action) {
	isBusy.value = true
	try {
		data.value = await action()
		return true
	} catch {
		// the call has shown its toast
		return false
	} finally {
		isBusy.value = false
	}
}

async function confirmRemove() {
	if (!(await run(() => removeLocation(name.value, removing.value.supplier)))) return
	removing.value = null
	toast.show({ title: "Location removed", tone: "success" })
	emit("changed")
}

function onAdded(audit) {
	data.value = audit
	isAdding.value = false
	toast.show({ title: "Location added", tone: "success" })
	emit("changed")
}

/** Mark not audited and reopen answer with the location's checklist, so the audit is read again after them. */
async function confirmReason(reason) {
	const { kind, location } = reasoning.value
	const config = REASON[kind]
	isBusy.value = true
	try {
		await config.action(name.value, location.supplier, reason)
	} catch {
		// the call has shown its toast
		return
	} finally {
		isBusy.value = false
	}
	reasoning.value = null
	toast.show({ title: config.done, tone: "success" })
	emit("changed")
	load(name.value, { refresh: true })
}

async function confirmAction() {
	const kind = confirming.value
	const action = kind === "start" ? startInventoryAudit : closeInventoryAudit
	if (!(await run(() => action(name.value)))) return
	confirming.value = ""
	toast.show({ title: CONFIRM[kind].done, tone: "success" })
	emit("changed")
}

/** A location's report opens as its own page; Download all stays a direct download. */
function openReport(location) {
	router.push({ name: "inventory-audit-report", params: { name: name.value, supplier: location.supplier } })
}

function openLocation(location) {
	if (!isStarted.value) return
	router.push({ name: "inventory-audit-location", params: { name: name.value, supplier: location.supplier } })
}
</script>

<template>
	<Dialog v-model:open="isOpen" :title="data?.period ? `Inventory Audit · ${data.period}` : 'Inventory Audit'" icon="shieldCheck" size="lg">
		<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
			<div class="h-[64px] rounded-lg bg-surface-gray-2" />
			<div class="h-[160px] rounded-lg bg-surface-gray-2" />
		</div>
		<div v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
			<p class="font-medium">Something went wrong</p>
			<p>{{ error }}</p>
		</div>
		<div v-else-if="data" class="flex flex-col gap-4" data-inventory-audit-detail>
			<div class="grid grid-cols-2 gap-px overflow-hidden rounded-md border border-outline-gray-2 bg-outline-gray-2 sm:grid-cols-3">
				<div v-for="[label, value] in facts" :key="label" class="bg-surface-cards p-3">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">{{ label }}</p>
					<p class="mt-0.5 text-sm font-semibold text-ink-gray-9 tabular-nums">{{ value }}</p>
				</div>
				<div class="bg-surface-cards p-3" :class="facts.length % 2 === 0 && 'col-span-2 sm:col-span-1'">
					<p class="text-[11px] font-medium text-ink-gray-5 uppercase">Status</p>
					<IndicatorPill class="mt-1" :label="data.status" :color="getStatusColor('EYP Inventory Audit', data.status)" data-audit-status />
				</div>
			</div>

			<div v-if="data.can_start || data.can_close || isStarted" class="flex flex-wrap gap-2">
				<Button v-if="data.can_start" variant="solid" :disabled="isBusy" data-audit-start @click="confirming = 'start'"><Icon name="checkSquare" :size="14" />Start Audit</Button>
				<Button v-if="data.can_close" variant="solid" :disabled="isBusy" data-audit-close @click="confirming = 'close'"><Icon name="lock" :size="14" />Close Audit</Button>
				<AuditReportButton v-if="isStarted" :audit="name" :period="data.period" label="Download all" data-audit-report-all />
			</div>

			<div v-if="isStarted" class="flex gap-1 border-b border-outline-gray-2" role="tablist">
				<button
					v-for="[key, label] in [['locations', 'Locations'], ['summary', 'Summary']]"
					:key="key"
					type="button"
					role="tab"
					:aria-selected="view === key"
					class="-mb-px min-h-10 border-b-2 px-3 text-sm font-semibold"
					:class="view === key ? 'border-accent text-ink-gray-9' : 'border-transparent text-ink-gray-5 hover:text-ink-gray-8'"
					:data-audit-view="key"
					@click="view = key"
				>
					{{ label }}
				</button>
			</div>

			<InventoryAuditSummary v-if="view === 'summary' && isStarted" :audit="name" />
			<section v-else class="flex flex-col gap-2" data-audit-locations>
				<div v-if="!isStarted" class="flex flex-wrap items-center justify-between gap-2">
					<h3 class="text-base font-semibold text-ink-gray-9">Locations</h3>
					<Button v-if="data.can_add_location" variant="outline" :disabled="isBusy" data-audit-add-location-open @click="isAdding = true"><Icon name="plus" :size="14" />Add location</Button>
				</div>
				<p v-if="data.my_locations_only" class="flex items-center gap-1.5 text-xs text-ink-gray-6" data-audit-my-locations>
					<Icon name="info" :size="13" />Showing only the locations assigned to you
				</p>
				<p v-if="!data.locations?.length" class="text-sm text-ink-gray-5">No locations in this audit</p>
				<ul class="flex flex-col gap-2">
					<li
						v-for="location in data.locations"
						:key="location.supplier"
						class="flex min-w-0 flex-wrap items-start justify-between gap-2 rounded-lg border border-outline-gray-2 bg-surface-white p-3"
						:class="isStarted && 'cursor-pointer hover:border-outline-gray-4 active:bg-surface-gray-1'"
						:role="isStarted ? 'button' : undefined"
						:tabindex="isStarted ? 0 : undefined"
						:data-audit-location="location.supplier"
						@click="openLocation(location)"
						@keydown.enter="openLocation(location)"
					>
						<div class="min-w-0 flex-1 basis-48">
							<div class="flex min-w-0 flex-wrap items-center gap-2">
								<p class="truncate font-medium text-ink-gray-9">{{ location.supplier_name || location.supplier }}</p>
								<IndicatorPill
									v-if="isStarted && location.status"
									:label="location.status"
									:color="getStatusColor('EYP Inventory Audit Location', location.status)"
									data-audit-location-status
								/>
							</div>
							<p v-if="location.assignees?.length" class="text-sm text-ink-gray-6" data-audit-assignees>
								<Icon name="users" :size="13" class="mr-1 inline align-[-2px]" />{{ getAssigneeNames(location) }}
							</p>
							<p v-else class="text-sm text-ink-orange-3" data-audit-assignees>No staff assigned</p>
							<p v-if="isStarted" class="mt-0.5 text-xs text-ink-gray-6 tabular-nums" data-audit-progress>
								<template v-if="location.status === NOT_AUDITED">Not audited · no score<template v-if="location.not_audited_reason"> · {{ location.not_audited_reason }}</template></template>
								<template v-else>
									{{ location.answered_count ?? 0 }}/{{ location.question_count ?? 0 }} answered
									<template v-if="location.status === 'Closed'"> · {{ formatCurrentLevel(location.current_level) }} · Score {{ formatPercent(location.score) }}</template>
								</template>
							</p>
						</div>
						<div v-if="data.can_add_location" class="flex shrink-0 gap-1.5">
							<Button variant="outline" :disabled="isBusy" data-audit-assign @click="picking = location"><Icon name="userCheck" :size="14" />Assign staff</Button>
							<Button variant="danger-outline" :disabled="isBusy" data-audit-remove @click="removing = location"><Icon name="trash" :size="14" />Remove</Button>
						</div>
						<div v-else-if="isStarted" class="flex shrink-0 flex-wrap items-center gap-1.5">
							<Button
								v-if="location.can_mark_not_audited"
								variant="danger-outline"
								:disabled="isBusy"
								data-audit-not-audited
								@click.stop="reasoning = { kind: 'not-audited', location }"
							>
								<Icon name="ban" :size="14" />Not audited
							</Button>
							<Button
								v-if="data.can_reopen && location.status === NOT_AUDITED"
								variant="outline"
								:disabled="isBusy"
								data-audit-location-reopen
								@click.stop="reasoning = { kind: 'reopen', location }"
							>
								<Icon name="rotateCcw" :size="14" />Reopen
							</Button>
							<Button variant="outline" data-audit-report @click.stop="openReport(location)"><Icon name="fileText" :size="14" />Report</Button>
							<Icon name="chevronRight" :size="18" class="text-ink-gray-5" />
						</div>
					</li>
				</ul>
			</section>
		</div>
		<template #actions>
			<Button variant="outline" @click="close">Close</Button>
		</template>
	</Dialog>
	<AuditStaffPickerDialog
		v-if="picking"
		:audit="name"
		:supplier="picking.supplier"
		:supplier-name="picking.supplier_name"
		:assignees="picking.assignees"
		@close="picking = null"
		@saved="onSaved"
	/>
	<AuditAddLocationDialog
		v-if="isAdding"
		:audit="name"
		:exclude="(data?.locations ?? []).map((location) => location.supplier)"
		@close="isAdding = false"
		@saved="onAdded"
	/>
	<AuditReasonDialog
		v-if="reasonConfig"
		:key="`${reasoning.kind}:${reasoning.location.supplier}`"
		:title="reasonConfig.title"
		:message="reasonConfig.message(placeName(reasoning.location))"
		:label="reasonConfig.label"
		:variant="reasonConfig.variant"
		:placeholder="reasonConfig.placeholder"
		:is-busy="isBusy"
		@close="reasoning = null"
		@confirm="confirmReason"
	/>
	<Dialog :open="Boolean(removing)" title="Remove Location" size="sm" @update:open="(open) => !open && (removing = null)">
		<p class="text-sm text-ink-gray-7" data-audit-remove-message>
			Remove {{ removing?.supplier_name || removing?.supplier }} from this audit? Its assigned staff are removed too.
		</p>
		<template #actions>
			<Button variant="outline" :disabled="isBusy" @click="removing = null">Cancel</Button>
			<Button variant="danger" :loading="isBusy" data-audit-remove-confirm @click="confirmRemove">Remove</Button>
		</template>
	</Dialog>
	<Dialog :open="Boolean(confirming)" :title="CONFIRM[confirming]?.title ?? ''" size="sm" @update:open="(open) => !open && (confirming = '')">
		<p class="text-sm text-ink-gray-7" data-audit-confirm-message>{{ CONFIRM[confirming]?.message }}</p>
		<template #actions>
			<Button variant="outline" :disabled="isBusy" @click="confirming = ''">Cancel</Button>
			<Button variant="solid" :loading="isBusy" data-audit-confirm @click="confirmAction">{{ CONFIRM[confirming]?.label }}</Button>
		</template>
	</Dialog>
</template>
