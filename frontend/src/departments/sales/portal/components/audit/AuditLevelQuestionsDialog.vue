<script setup>
import { computed, ref } from "vue"
import { getAuditLevel, saveAuditLevelQuestions } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useToastStore } from "@/stores/toast"
import { FORM_FIELDS, toQuestionsPayload } from "./audit"

/** Audit settings > a level's checklist questions in display order: add, edit, move up or down, deactivate.
 * Saved questions are never deleted (started audits keep their own copy); only a new, unsaved row can be removed. */
const props = defineProps({ level: { type: String, required: true } })
const emit = defineEmits(["close", "saved"])
const toast = useToastStore()
const detail = ref(null)
const rows = ref([])
const isLoading = ref(true)
const isSaving = ref(false)
const error = ref("")
let nextKey = 0
const open = computed({ get: () => true, set: (value) => !value && emit("close") })
const title = computed(() => (detail.value ? `L${detail.value.level_no} · ${detail.value.level_name}` : "Questions"))
const activeCount = computed(() => rows.value.filter((row) => row.is_active).length)

function toRows(level) {
	detail.value = level
	rows.value = (level.questions ?? []).map((question) => ({
		key: question.name ?? `new-${nextKey++}`,
		name: question.name,
		...Object.fromEntries(FORM_FIELDS.map((field) => [field, question[field] ?? ""])),
		proof_mandatory: Boolean(question.proof_mandatory),
		is_active: Boolean(question.is_active),
	}))
}

async function load() {
	try {
		toRows(await getAuditLevel(props.level))
	} catch {
		// the call has shown its toast
	} finally {
		isLoading.value = false
	}
}

function add() {
	rows.value = [...rows.value, { key: `new-${nextKey++}`, name: null, ...Object.fromEntries(FORM_FIELDS.map((field) => [field, ""])), proof_mandatory: false, is_active: true }]
}

function move(index, step) {
	const next = [...rows.value]
	const [row] = next.splice(index, 1)
	next.splice(index + step, 0, row)
	rows.value = next
}

function remove(index) {
	rows.value = rows.value.filter((_, position) => position !== index)
}

async function save() {
	error.value = ""
	if (rows.value.some((row) => !row.question.trim())) {
		error.value = "Every question needs its control point text"
		return
	}
	isSaving.value = true
	try {
		toRows(await saveAuditLevelQuestions(props.level, toQuestionsPayload(rows.value)))
		toast.success("Saved", `Questions of ${title.value} saved`)
		emit("saved", detail.value)
	} catch {
		// the call has shown its toast
	} finally {
		isSaving.value = false
	}
}

load()
</script>

<template>
	<Dialog v-model:open="open" :title="title" description="Checklist questions in the order staff see them" icon="list" size="lg">
		<div class="flex flex-col gap-3" data-audit-level-questions>
			<p v-if="isLoading" class="flex items-center justify-center gap-2 py-8 text-sm text-ink-gray-5"><Spinner :size="16" />Loading questions…</p>
			<template v-else>
				<p class="text-xs text-ink-gray-5" data-audit-question-count>{{ activeCount }} active of {{ rows.length }}. Changes apply to audits started after saving.</p>
				<p v-if="!rows.length" class="py-4 text-center text-sm text-ink-gray-5">No questions yet</p>
				<ol class="flex flex-col gap-2">
					<li
						v-for="(row, index) in rows"
						:key="row.key"
						class="flex flex-col gap-2 rounded-lg border border-outline-gray-2 p-3"
						:class="row.is_active ? 'bg-surface-cards' : 'bg-surface-gray-1 opacity-75'"
						:data-audit-question-row="index"
					>
						<div class="flex items-center gap-1">
							<span class="text-xs font-semibold text-ink-gray-6 tabular-nums">{{ index + 1 }}</span>
							<span v-if="!row.is_active" class="rounded-xs bg-surface-gray-2 px-1.5 py-0.5 text-[11px] text-ink-gray-6">Inactive</span>
							<span v-if="!row.name" class="rounded-xs bg-surface-blue-1 px-1.5 py-0.5 text-[11px] text-ink-blue-3">New</span>
							<span class="ml-auto flex gap-1">
								<Button variant="ghost" class="!px-2" :disabled="index === 0" aria-label="Move up" data-audit-question-up @click="move(index, -1)"><Icon name="arrowUp" :size="15" /></Button>
								<Button variant="ghost" class="!px-2" :disabled="index === rows.length - 1" aria-label="Move down" data-audit-question-down @click="move(index, 1)"><Icon name="arrowDown" :size="15" /></Button>
								<Button v-if="!row.name" variant="ghost" class="!px-2 text-ink-red-4" aria-label="Remove new question" data-audit-question-remove @click="remove(index)"><Icon name="trash" :size="15" /></Button>
							</span>
						</div>
						<Input v-model="row.code" label="Code" placeholder="3.2b" data-audit-code-input />
						<Textarea v-model="row.question" label="Question (control point)" rows="2" required data-audit-question-input />
						<Textarea v-model="row.description" label="Guidance" rows="2" data-audit-description-input />
						<Textarea v-model="row.steps" label="Steps (and what to record)" rows="4" data-audit-steps-input />
						<Textarea v-model="row.complete_means" label="Complete means" rows="1" data-audit-complete-means-input />
						<Textarea v-model="row.partial_means" label="Partial means" rows="1" data-audit-partial-means-input />
						<Textarea v-model="row.not_done_means" label="Not Done means" rows="1" data-audit-not-done-means-input />
						<div class="flex flex-wrap gap-4 text-sm text-ink-gray-8">
							<label class="inline-flex min-h-10 items-center gap-2"><input v-model="row.proof_mandatory" type="checkbox" class="size-4 accent-accent" data-audit-proof-mandatory />Proof mandatory</label>
							<label class="inline-flex min-h-10 items-center gap-2"><input v-model="row.is_active" type="checkbox" class="size-4 accent-accent" data-audit-question-active />Active</label>
						</div>
					</li>
				</ol>
				<Button variant="outline" class="self-start" data-audit-question-add @click="add"><Icon name="plus" :size="14" />Add question</Button>
				<p v-if="error" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-audit-questions-error>{{ error }}</p>
			</template>
		</div>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="emit('close')">Close</Button>
			<Button variant="solid" :loading="isSaving" :disabled="isLoading" data-audit-questions-save @click="save">Save</Button>
		</template>
	</Dialog>
</template>
