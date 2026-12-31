<script setup>
import { computed, ref } from "vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Spinner from "@/components/ui/Spinner.vue"
import AuditComments from "./AuditComments.vue"
import AuditReasonDialog from "./AuditReasonDialog.vue"
import { ANSWER, ANSWER_STATUSES, NOT_APPLICABLE } from "./audit"

/** One checklist question on the location page: its code, title and guidance, the form's steps and what each status
 * means (folded), status buttons, photo and voice proofs, and its comments (typed, or the English text of a voice
 * note). `canComment` keeps Add comment on a read-only question (SD Management). N/A first asks why it does not apply. */
const props = defineProps({
	question: { type: Object, required: true },
	number: { type: String, default: "" },
	readonly: Boolean,
	canComment: Boolean,
	isSaving: Boolean,
	isUploading: Boolean,
})
const emit = defineEmits(["save", "add-proofs", "delete-proof", "view-photo", "comments-changed"])
const STATUS_CLASSES = {
	Complete: "border-surface-green-3 bg-surface-green-1 text-ink-green-3",
	Partial: "border-surface-amber-3 bg-surface-amber-1 text-ink-amber-3",
	"Not Done": "border-outline-red-3 bg-surface-red-1 text-ink-red-4",
	[NOT_APPLICABLE]: "border-outline-gray-4 bg-surface-gray-2 text-ink-gray-8",
}
/** The proof whose delete is waiting for confirmation. */
const deleting = ref(null)
const isAskingReason = ref(false)
const photos = computed(() => props.question.proofs.filter((proof) => proof.kind === "Photo"))
const voices = computed(() => props.question.proofs.filter((proof) => proof.kind === "Voice"))
const needsProof = computed(() => Boolean(props.question.proof_mandatory) && props.question.status !== NOT_APPLICABLE && !props.question.proofs?.length)
const MEANING_FIELDS = { Complete: "complete_means", Partial: "partial_means", "Not Done": "not_done_means" }
const meanings = computed(() =>
	ANSWER_STATUSES.map((option) => ({ ...option, text: props.question[MEANING_FIELDS[option.value]] })).filter((option) => option.text),
)

function setStatus(value) {
	if (props.readonly || props.isSaving) return
	if (value === NOT_APPLICABLE && props.question.status !== value) isAskingReason.value = true
	else emit("save", { status: props.question.status === value ? "" : value })
}

function saveNotApplicable(reason) {
	isAskingReason.value = false
	emit("save", { status: NOT_APPLICABLE, reason })
}

function onFiles(event) {
	const files = [...(event.target.files ?? [])]
	event.target.value = ""
	if (files.length) emit("add-proofs", files)
}

function confirmDelete() {
	const proof = deleting.value
	deleting.value = null
	if (proof) emit("delete-proof", proof)
}
</script>

<template>
	<article class="relative flex flex-col gap-3 rounded-lg border border-outline-gray-2 bg-surface-cards p-3" :data-audit-question="question.answer">
		<header class="flex items-start gap-2">
			<span v-if="number" class="mt-0.5 shrink-0 rounded-xs bg-surface-gray-2 px-1.5 py-0.5 text-xs font-semibold text-ink-gray-7 tabular-nums">{{ number }}</span>
			<div class="min-w-0 flex-1">
				<p class="font-medium text-ink-gray-9" data-audit-question-text>{{ question.question }}</p>
				<p v-if="question.description" class="mt-0.5 text-sm text-ink-gray-6" data-audit-question-description>{{ question.description }}</p>
			</div>
			<Spinner v-if="isSaving" :size="14" class="mt-1 shrink-0 text-ink-gray-5" />
		</header>
		<details v-if="question.steps || meanings.length" class="rounded-md bg-surface-gray-1 px-3 py-2 text-sm text-ink-gray-7" data-audit-question-guide>
			<summary class="min-h-8 cursor-pointer py-1 font-medium text-ink-gray-8">How to check</summary>
			<p v-if="question.steps" class="mt-1 whitespace-pre-line" data-audit-question-steps>{{ question.steps }}</p>
			<dl v-if="meanings.length" class="mt-2 flex flex-col gap-1" data-audit-question-meanings>
				<div v-for="option in meanings" :key="option.value" class="flex items-start gap-1.5" :data-audit-question-meaning="option.value">
					<dt class="inline-flex shrink-0 items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold whitespace-nowrap" :class="option.pill">
						<Icon :name="option.icon" :size="12" />{{ option.label }}
					</dt>
					<dd class="min-w-0">{{ option.text }}</dd>
				</div>
			</dl>
		</details>
		<p
			v-if="question.proof_mandatory"
			class="self-start rounded-xs px-1.5 py-0.5 text-[11px] font-semibold"
			:class="needsProof ? 'bg-surface-red-1 text-ink-red-4' : 'bg-surface-green-1 text-ink-green-3'"
			data-audit-proof-required
		>
			Proof required
		</p>

		<div class="grid grid-cols-4 gap-1.5" role="group" aria-label="Status">
			<button
				v-for="option in ANSWER_STATUSES"
				:key="option.value"
				type="button"
				class="flex min-h-12 flex-col items-center justify-center gap-1 rounded-md border px-1 py-1.5 text-sm font-semibold transition-colors disabled:cursor-not-allowed"
				:class="question.status === option.value ? STATUS_CLASSES[option.value] : 'border-outline-gray-3 bg-surface-white text-ink-gray-7'"
				:aria-pressed="question.status === option.value"
				:disabled="readonly || isSaving"
				:data-audit-status-button="option.value"
				@click="setStatus(option.value)"
			>
				<Icon :name="option.icon" :size="18" class="shrink-0" :data-audit-status-icon="option.icon" />
				<span>{{ option.label }}</span>
			</button>
		</div>

		<div v-if="photos.length" class="flex flex-wrap gap-2" data-audit-photos>
			<div v-for="proof in photos" :key="proof.file" class="relative" :data-audit-proof="proof.file">
				<button type="button" class="block size-20 overflow-hidden rounded-md border border-outline-gray-2 bg-surface-gray-1" :aria-label="`View ${proof.file_name}`" @click="emit('view-photo', proof)">
					<img :src="proof.file_url" :alt="proof.file_name" class="size-full object-cover" loading="lazy" />
				</button>
				<button
					v-if="!readonly && proof.can_delete"
					type="button"
					class="absolute -top-2 -right-2 grid size-7 place-items-center rounded-full border border-outline-gray-2 bg-surface-cards text-ink-red-4 shadow-sm"
					:aria-label="`Delete ${proof.file_name}`"
					:disabled="isSaving"
					data-audit-proof-delete
					@click="deleting = proof"
				>
					<Icon name="close" :size="14" />
				</button>
			</div>
		</div>
		<ul v-if="voices.length" class="flex flex-col gap-2" data-audit-voices>
			<li v-for="proof in voices" :key="proof.file" class="flex items-center gap-2" :data-audit-proof="proof.file">
				<audio :src="proof.file_url" controls preload="none" class="h-10 min-w-0 flex-1" />
				<Button v-if="!readonly && proof.can_delete" variant="ghost" class="shrink-0 text-ink-red-4" :aria-label="`Delete ${proof.file_name}`" :disabled="isSaving" data-audit-proof-delete @click="deleting = proof">
					<Icon name="trash" :size="15" />
				</Button>
			</li>
		</ul>
		<AuditComments :doctype="ANSWER" :name="question.answer" :comments="question.comments ?? []" :readonly="readonly && !canComment" @changed="emit('comments-changed')" />

		<div v-if="!readonly" class="flex flex-wrap items-center gap-2" data-audit-proof-actions>
			<label class="relative inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border border-outline-gray-3 bg-surface-cards px-3 text-[13px] font-semibold text-ink-gray-8 hover:bg-surface-gray-2">
				<Icon name="camera" :size="15" />Photo
				<input type="file" accept="image/*" capture="environment" multiple class="hidden" :disabled="isUploading" data-audit-photo-input @change="onFiles" />
			</label>
			<label class="relative inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border border-outline-gray-3 bg-surface-cards px-3 text-[13px] font-semibold text-ink-gray-8 hover:bg-surface-gray-2">
				<Icon name="image" :size="15" />Gallery
				<input type="file" accept="image/*" multiple class="hidden" :disabled="isUploading" data-audit-gallery-input @change="onFiles" />
			</label>
			<span v-if="isUploading" class="flex items-center gap-1.5 text-xs text-ink-gray-6"><Spinner :size="13" />Uploading…</span>
		</div>
		<p v-if="question.updated_by_name || question.updated_by" class="text-[11px] text-ink-gray-5" data-audit-updated>
			Updated by {{ question.updated_by_name || question.updated_by }}
		</p>
		<Dialog :open="Boolean(deleting)" title="Delete Proof" size="sm" @update:open="(open) => !open && (deleting = null)">
			<p class="text-sm text-ink-gray-7" data-audit-proof-delete-message>Delete {{ deleting?.file_name }}? This cannot be undone.</p>
			<template #actions>
				<Button variant="outline" data-audit-proof-delete-cancel @click="deleting = null">Cancel</Button>
				<Button variant="danger" data-audit-proof-delete-confirm @click="confirmDelete">Delete</Button>
			</template>
		</Dialog>
		<AuditReasonDialog
			v-if="isAskingReason"
			title="Mark N/A"
			message="Why does this not apply? It is saved as a comment on this check."
			label="Save"
			placeholder="For example: no stock kept at this location"
			@close="isAskingReason = false"
			@confirm="saveNotApplicable"
		/>
	</article>
</template>
