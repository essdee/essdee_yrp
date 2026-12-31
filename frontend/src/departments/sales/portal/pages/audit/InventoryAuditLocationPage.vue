<script setup>
import { computed, onBeforeUnmount, reactive, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { addAnswerProof, closeLocation, deleteAnswerProof, getLocationChecklist, reopenLocation, saveAnswer } from "@/api/audit"
import AuditQuestionCard from "@/components/audit/AuditQuestionCard.vue"
import AuditReasonDialog from "@/components/audit/AuditReasonDialog.vue"
import AuditSampleCount from "@/components/audit/AuditSampleCount.vue"
import { NOT_AUDITED, PERCENT_BAND_CLASSES, PERCENT_BAR_CLASSES, SAMPLE_COUNT, formatCurrentLevel, formatPercent, getAssigneeNames, getPercentBand } from "@/components/audit/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { getStatusColor } from "@/config/status"
import { acquireSocket, releaseSocket } from "@/realtime/socket"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"
import { useBootStore } from "@/stores/boot"
import { useToastStore } from "@/stores/toast"

/** Audit > Inventory > a location's checklist, mobile first: one card per question under its level. Each change
 * saves at once and the checklist is read again; other people on the same location see it live over Socket.IO
 * (no polling). */
const EVENTS = ["audit_answer_updated", "audit_location_updated"]
const RELOAD_DELAY = 250
const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const name = computed(() => String(route.params.name ?? ""))
const supplier = computed(() => String(route.params.supplier ?? ""))
const key = computed(() => `${name.value}/${supplier.value}`)
const { data: checklist, isLoading, error, load } = useDetailLoader(() => getLocationChecklist(name.value, supplier.value), "Failed to load the checklist")
const collapsed = reactive(new Set())
const saving = reactive(new Set())
const uploading = reactive(new Set())
const isBusy = ref(false)
const isReopening = ref(false)
const showMissing = ref(false)
const viewing = ref(null)
let reloadTimer = null

const isAuditOpen = computed(() => checklist.value?.status === "Audit Started")
const isClosed = computed(() => checklist.value?.location_status === "Closed")
const isNotAudited = computed(() => checklist.value?.location_status === NOT_AUDITED)
const canWork = computed(() => Boolean(checklist.value?.can_work))
const levels = computed(() => checklist.value?.levels ?? [])
const missing = computed(() => checklist.value?.missing ?? [])
const progress = computed(() => {
	const answered = levels.value.reduce((sum, level) => sum + level.answered_count, 0)
	const total = levels.value.reduce((sum, level) => sum + level.question_count, 0)
	return { answered, total, percent: total ? Math.round((100 * answered) / total) : 0 }
})
const assigneeNames = computed(() => (checklist.value ? getAssigneeNames(checklist.value) : ""))

/** A newer read wins (`useDetailLoader`), so a live re-read started before a change cannot put old data back. */
function reload() {
	clearTimeout(reloadTimer)
	return load(key.value, { refresh: true })
}

/** A burst of events (an upload, a close) reads once. */
function scheduleReload() {
	clearTimeout(reloadTimer)
	reloadTimer = setTimeout(reload, RELOAD_DELAY)
}

/** A question's change, then the checklist read again (level %s, progress and what blocks the close are the
 * server's); also after a failed or partly done change (one of several uploads). */
async function track(set, question, action) {
	set.add(question.answer)
	try {
		await action()
	} catch {
		// the call has shown its toast
	} finally {
		await reload()
		set.delete(question.answer)
	}
}

const save = (question, change) => track(saving, question, () => saveAnswer(question.answer, change.status, change.reason))
const deleteProof = (question, proof) => track(saving, question, () => deleteAnswerProof(question.answer, proof.file))
const addProofs = (question, files) =>
	track(uploading, question, async () => {
		for (const file of files) await addAnswerProof(question.answer, file)
	})

async function runLocation(action, done, ...args) {
	isBusy.value = true
	try {
		await action(name.value, supplier.value, ...args)
		toast.show({ title: done, tone: "success" })
		await reload()
		return true
	} catch {
		// the call has shown the server's message, which lists what is missing
		return false
	} finally {
		isBusy.value = false
	}
}

async function confirmReopen(reason) {
	if (await runLocation(reopenLocation, "Location reopened", reason)) isReopening.value = false
}

function toggleLevel(level) {
	if (collapsed.has(level)) collapsed.delete(level)
	else collapsed.add(level)
}

function openReport() {
	router.push({ name: "inventory-audit-report", params: { name: name.value, supplier: supplier.value } })
}

function back() {
	router.push({ name: "inventory-audits-detail", params: { name: name.value }, query: { tab: "inventory" } })
}

/** Socket.IO only: an event for this location, or a reconnect (events may have been missed), re-reads once. */
const socket = acquireSocket(useBootStore().socket)
let hasConnected = Boolean(socket.connected)
const onEvent = (payload) => {
	if (payload?.inventory_audit === name.value && payload?.supplier === supplier.value) scheduleReload()
}
const onConnect = () => {
	if (hasConnected) scheduleReload()
	hasConnected = true
}
socket.on("connect", onConnect)
EVENTS.forEach((event) => socket.on(event, onEvent))
/** A comment on this audit (typed, or a voice note's English text) re-reads the checklist. */
useDoctypeUpdates("EYP Inventory Audit", reload, { name: () => name.value })
/** A sample count row added, edited or deleted (Frappe's own list_update of its doctype) re-reads the checklist. */
useDoctypeUpdates(SAMPLE_COUNT, scheduleReload)

watch(key, (value) => {
	collapsed.clear()
	load(value)
}, { immediate: true })

onBeforeUnmount(() => {
	clearTimeout(reloadTimer)
	socket.off("connect", onConnect)
	EVENTS.forEach((event) => socket.off(event, onEvent))
	releaseSocket()
})
</script>

<template>
	<section class="relative flex h-full min-h-0 flex-col overflow-hidden bg-canvas" data-audit-location-page>
		<header class="shrink-0 border-b border-outline-gray-1 bg-surface-cards px-3 py-2.5 shadow-sm">
			<div class="mx-auto flex max-w-3xl items-start gap-2">
				<Button variant="ghost" class="!px-2" aria-label="Back to the audit" data-audit-back @click="back"><Icon name="arrowLeft" :size="18" /></Button>
				<div class="min-w-0 flex-1">
					<h1 class="truncate text-base leading-tight font-semibold text-ink-gray-9" data-audit-location-name>
						{{ checklist?.supplier_name || supplier }}
					</h1>
					<p class="truncate text-xs text-ink-gray-5">
						{{ checklist?.period || "Inventory Audit" }}<template v-if="assigneeNames"> · {{ assigneeNames }}</template>
					</p>
				</div>
				<IndicatorPill
					v-if="checklist?.location_status"
					class="mt-1 shrink-0"
					:label="checklist.location_status"
					:color="getStatusColor('EYP Inventory Audit Location', checklist.location_status)"
					data-audit-location-status
				/>
			</div>
			<div v-if="checklist" class="mx-auto mt-2 flex max-w-3xl items-center gap-2">
				<div class="h-2 flex-1 overflow-hidden rounded-full bg-surface-gray-2" role="progressbar" :aria-valuenow="progress.percent" aria-valuemin="0" aria-valuemax="100">
					<div class="h-full rounded-full transition-[width]" :class="PERCENT_BAR_CLASSES[getPercentBand(progress.percent)]" :style="{ width: `${progress.percent}%` }" data-audit-location-progress-bar />
				</div>
				<span class="shrink-0 text-xs font-medium text-ink-gray-6 tabular-nums" data-audit-location-progress>{{ progress.answered }}/{{ progress.total }} answered</span>
				<span v-if="levels.length" class="shrink-0 rounded-xs bg-surface-gray-2 px-1.5 py-0.5 text-xs font-semibold text-ink-gray-8" data-audit-current-level>
					{{ checklist.current_level ? `Current level ${formatCurrentLevel(checklist.current_level)}` : formatCurrentLevel(null) }}
				</span>
			</div>
		</header>

		<main class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3">
			<div class="mx-auto flex max-w-3xl flex-col gap-3">
				<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
					<div class="h-12 rounded-lg bg-surface-gray-2" />
					<div class="h-48 rounded-lg bg-surface-gray-2" />
					<div class="h-48 rounded-lg bg-surface-gray-2" />
				</div>
				<div v-else-if="error && !checklist" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
					<p class="font-medium">Something went wrong</p>
					<p>{{ error }}</p>
				</div>
				<template v-else-if="checklist">
					<p v-if="!canWork" class="flex items-center gap-1.5 rounded-md bg-surface-gray-1 px-3 py-2 text-sm text-ink-gray-7" data-audit-readonly>
						<Icon name="lock" :size="14" />
						{{ isClosed ? "This location is closed." : isNotAudited ? `This location was marked not audited.${checklist.not_audited_reason ? ` Reason: ${checklist.not_audited_reason}` : ""}` : !isAuditOpen ? "This audit is not open for changes." : "You can view this checklist; only its assigned staff can change it." }}
					</p>
					<details class="rounded-md border border-outline-gray-2 bg-surface-cards px-3 py-2 text-sm text-ink-gray-7" data-audit-marking-guide>
						<summary class="min-h-8 cursor-pointer py-1 font-medium text-ink-gray-8">How to mark</summary>
						<ul class="mt-1 flex list-disc flex-col gap-1 pl-5">
							<li>Mark each check Complete, Partial, Not Done or N/A. Open "How to check" for the steps and what each mark means.</li>
							<li>A Partial or Not Done is not finished until "whose fix" is written in Comments: Own, IT or Other dept.</li>
							<li>Does not apply? Mark N/A and write why. N/A is left out of the score.</li>
							<li>Before you leave, read the Not Done list back to them: no surprises later.</li>
						</ul>
					</details>
					<section
						v-for="level in levels"
						:key="level.level"
						class="flex flex-col gap-2"
						:data-audit-level="level.level_no"
					>
						<button
							type="button"
							class="flex min-h-12 w-full items-center gap-2 rounded-lg border border-outline-gray-2 bg-surface-cards px-3 py-2 text-left"
							:aria-expanded="!collapsed.has(level.level)"
							data-audit-level-toggle
							@click="toggleLevel(level.level)"
						>
							<Icon :name="collapsed.has(level.level) ? 'chevronRight' : 'chevronDown'" :size="16" class="shrink-0 text-ink-gray-5" />
							<span class="min-w-0 flex-1">
								<span class="block truncate font-semibold text-ink-gray-9">L{{ level.level_no }} · {{ level.level_name }}</span>
								<span class="text-xs text-ink-gray-5 tabular-nums" data-audit-level-count>{{ level.answered_count }}/{{ level.question_count }} answered</span>
							</span>
							<span class="shrink-0 rounded-xs px-2 py-1 text-sm font-semibold tabular-nums" :class="PERCENT_BAND_CLASSES[getPercentBand(level.percent)]" data-audit-level-percent>
								{{ formatPercent(level.percent) }}
							</span>
						</button>
						<div v-show="!collapsed.has(level.level)" class="flex flex-col gap-2">
							<AuditQuestionCard
								v-for="(question, index) in level.questions"
								:key="question.answer"
								:question="question"
								:number="question.code || `${level.level_no}.${index + 1}`"
								:readonly="!canWork"
								:can-comment="Boolean(checklist.can_comment)"
								:is-saving="saving.has(question.answer)"
								:is-uploading="uploading.has(question.answer)"
								@save="(change) => save(question, change)"
								@add-proofs="(files) => addProofs(question, files)"
								@delete-proof="(proof) => deleteProof(question, proof)"
								@view-photo="(proof) => (viewing = proof)"
								@comments-changed="reload"
							/>
						</div>
					</section>
					<p v-if="!levels.length" class="py-8 text-center text-sm text-ink-gray-5">No questions in this checklist</p>
					<AuditSampleCount :audit="name" :supplier="supplier" :rows="checklist.sample_counts ?? []" :can-work="canWork" @changed="reload" />
				</template>
			</div>
		</main>

		<footer v-if="checklist" class="shrink-0 border-t border-outline-gray-1 bg-surface-cards px-3 py-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))]">
			<div class="mx-auto flex max-w-3xl flex-col gap-2">
				<div v-if="canWork && missing.length" class="text-xs text-ink-orange-3" data-audit-missing>
					<button type="button" class="flex items-center gap-1 font-semibold" :aria-expanded="showMissing" @click="showMissing = !showMissing">
						<Icon name="warning" :size="13" />{{ missing.length }} to finish before closing
						<Icon :name="showMissing ? 'chevronDown' : 'chevronRight'" :size="13" />
					</button>
					<ul v-if="showMissing" class="mt-1 flex max-h-40 list-disc flex-col gap-0.5 overflow-y-auto pl-5 text-ink-gray-7">
						<li v-for="item in missing" :key="`${item.answer}-${item.reason}`" data-audit-missing-item>{{ item.question }} — {{ item.reason }}</li>
					</ul>
				</div>
				<div class="flex flex-wrap items-center gap-2">
					<Button v-if="isClosed || checklist.status === 'Audit Closed'" variant="outline" class="min-h-11" data-audit-report @click="openReport">
						<Icon name="fileText" :size="14" />Report
					</Button>
					<Button v-if="checklist.can_reopen" variant="outline" class="min-h-11" :disabled="isBusy" data-audit-reopen @click="isReopening = true">
						<Icon name="rotateCcw" :size="14" />Reopen location
					</Button>
					<Button
						v-if="canWork"
						variant="solid"
						class="ml-auto min-h-11 flex-1 sm:flex-none"
						:loading="isBusy"
						:disabled="missing.length > 0"
						data-audit-close-location
						@click="runLocation(closeLocation, 'Location closed')"
					>
						<Icon name="lock" :size="14" />Close location
					</Button>
				</div>
			</div>
		</footer>
	</section>

	<Dialog :open="Boolean(viewing)" :title="viewing?.file_name || 'Photo'" size="document" @update:open="(open) => !open && (viewing = null)">
		<img v-if="viewing" :src="viewing.file_url" :alt="viewing.file_name" class="mx-auto max-h-[75dvh] w-auto max-w-full rounded-md object-contain" data-audit-photo-large />
		<p v-if="viewing?.owner_name || viewing?.owner" class="mt-2 text-xs text-ink-gray-5">Added by {{ viewing.owner_name || viewing.owner }}</p>
	</Dialog>
	<AuditReasonDialog
		v-if="isReopening"
		title="Reopen Location"
		:message="`Reopen ${checklist?.supplier_name || supplier}? Its staff can change the checklist again until it is closed.`"
		label="Reopen"
		placeholder="Why is this location reopened?"
		:is-busy="isBusy"
		@close="isReopening = false"
		@confirm="confirmReopen"
	/>
</template>
