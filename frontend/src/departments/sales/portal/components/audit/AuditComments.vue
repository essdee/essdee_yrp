<script setup>
import { computed, ref } from "vue"
import { addAuditComment, deleteAuditComment, editAuditComment } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { formatDatetime } from "@/components/list/format"
import { useBootStore } from "@/stores/boot"
import AuditVoiceRecorder from "./AuditVoiceRecorder.vue"

/** The read-only comments of a question or a finding, with Add comment (typed or a voice note), and Edit comment and
 * Delete comment (its author or a System Manager, for a typed comment and a voice note's text alike). Each comment is its own record on the server, so the question or finding is never
 * saved; `changed` passes the server's `{ comments }` and other screens reload over Socket.IO. */
const props = defineProps({
	doctype: { type: String, required: true },
	name: { type: String, required: true },
	comments: { type: Array, default: () => [] },
	readonly: Boolean,
})
const emit = defineEmits(["changed"])
const boot = useBootStore()
/** `{ comment }` while the dialog is open: null to add one, else the comment being edited. */
const dialog = ref(null)
const text = ref("")
const voice = ref(null)
const isBusy = ref(false)
/** The comment whose Delete is being confirmed. */
const deleting = ref(null)
const voiceUrl = computed(() => (voice.value && globalThis.URL?.createObjectURL ? URL.createObjectURL(voice.value) : ""))
const canSubmit = computed(() => Boolean(voice.value || text.value.trim()))

const canEdit = (comment) => !props.readonly && (comment.owner === boot.user || boot.roles.includes("System Manager"))

function open(comment = null) {
	dialog.value = { comment }
	text.value = comment?.content ?? ""
	voice.value = null
}

function close() {
	if (!isBusy.value) dialog.value = null
}

function onAudioFile(event) {
	voice.value = event.target.files?.[0] ?? null
	event.target.value = ""
}

async function confirmDelete() {
	isBusy.value = true
	try {
		const reply = await deleteAuditComment(deleting.value.name)
		deleting.value = null
		emit("changed", reply)
	} catch {
		// the call has shown its toast
	} finally {
		isBusy.value = false
	}
}

async function submit() {
	if (!canSubmit.value) return
	const comment = dialog.value.comment
	isBusy.value = true
	try {
		const reply = comment
			? await editAuditComment(comment.name, text.value.trim())
			: await addAuditComment(props.doctype, props.name, voice.value ? { file: voice.value } : { content: text.value.trim() })
		dialog.value = null
		emit("changed", reply)
	} catch {
		// the call has shown its toast
	} finally {
		isBusy.value = false
	}
}
</script>

<template>
	<section class="flex flex-col gap-1.5" data-audit-comments>
		<ul v-if="comments.length" class="flex flex-col gap-1.5">
			<li v-for="comment in comments" :key="comment.name" class="rounded-md bg-surface-gray-1 px-2.5 py-2 text-sm text-ink-gray-8" :data-audit-comment="comment.name">
				<p class="whitespace-pre-line" data-audit-comment-content>{{ comment.content }}</p>
				<p class="mt-0.5 flex items-center gap-2 text-[11px] text-ink-gray-5">
					<span>{{ comment.owner_name || comment.owner }} · {{ formatDatetime(comment.creation) }}</span>
					<button v-if="canEdit(comment)" type="button" class="ml-auto font-semibold text-ink-gray-7 hover:text-ink-gray-9" data-audit-comment-edit @click="open(comment)">Edit comment</button>
					<button v-if="canEdit(comment)" type="button" class="font-semibold text-ink-red-4 hover:text-ink-red-5" data-audit-comment-delete @click="deleting = comment">Delete comment</button>
				</p>
			</li>
		</ul>
		<Button v-if="!readonly" variant="outline" class="min-h-11 self-start" data-audit-comment-add @click="open()"><Icon name="message" :size="15" />Add comment</Button>

		<Dialog :open="Boolean(dialog)" :title="dialog?.comment ? 'Edit Comment' : 'Add Comment'" size="sm" @update:open="(value) => !value && close()">
			<div class="flex flex-col gap-3" data-audit-comment-dialog>
				<div v-if="voice" class="flex items-center gap-2" data-audit-comment-voice>
					<audio v-if="voiceUrl" :src="voiceUrl" controls class="h-10 min-w-0 flex-1" />
					<span v-else class="min-w-0 flex-1 truncate text-sm text-ink-gray-7">{{ voice.name }}</span>
					<Button variant="ghost" class="shrink-0 text-ink-red-4" aria-label="Discard the voice note" :disabled="isBusy" data-audit-comment-voice-discard @click="voice = null"><Icon name="trash" :size="15" /></Button>
				</div>
				<Textarea v-else v-model="text" label="Comment" rows="3" placeholder="Write a comment…" :disabled="isBusy" class="text-base" data-audit-comment-text />
				<p v-if="voice" class="text-xs text-ink-gray-5">The voice note is saved and its English text is added as the comment, or "Voice note (not transcribed)" when it cannot be read.</p>
				<div v-if="!dialog?.comment && !voice && !text.trim()" class="flex flex-wrap items-center gap-2" data-audit-comment-voice-actions>
					<AuditVoiceRecorder :disabled="isBusy" @recorded="(file) => (voice = file)" />
					<label class="relative inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border border-outline-gray-3 bg-surface-cards px-3 text-[13px] font-semibold text-ink-gray-8 hover:bg-surface-gray-2">
						<Icon name="paperclip" :size="15" />Audio file
						<input type="file" accept="audio/*" class="hidden" data-audit-comment-audio-input @change="onAudioFile" />
					</label>
				</div>
			</div>
			<template #actions>
				<Button variant="outline" :disabled="isBusy" @click="close">Cancel</Button>
				<Button variant="solid" :disabled="!canSubmit" :loading="isBusy" data-audit-comment-submit @click="submit">{{ dialog?.comment ? "Save" : "Add comment" }}</Button>
			</template>
		</Dialog>
		<Dialog :open="Boolean(deleting)" title="Delete Comment" size="sm" @update:open="(value) => !value && !isBusy && (deleting = null)">
			<p class="text-sm text-ink-gray-7" data-audit-comment-delete-message>Delete this comment? This cannot be undone.</p>
			<template #actions>
				<Button variant="outline" :disabled="isBusy" data-audit-comment-delete-cancel @click="deleting = null">Cancel</Button>
				<Button variant="danger" :loading="isBusy" data-audit-comment-delete-confirm @click="confirmDelete">Delete</Button>
			</template>
		</Dialog>
	</section>
</template>
