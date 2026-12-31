<script setup>
import { ref, watch } from "vue"
import { saveInternalComment } from "@/api/packing-slips"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import { can } from "@/permissions"
import { useToastStore } from "@/stores/toast"

/** Fusion internal comment row: lock, "Internal", the text, and Add/Edit for the allowed roles. */
const props = defineProps({
	name: { type: String, required: true },
	comment: { type: String, default: "" },
})
const emit = defineEmits(["saved"])

const toast = useToastStore()
const canEdit = can("components.packingSlipActions.internalComment")
const isEditing = ref(false)
const draft = ref("")
const isSaving = ref(false)

watch(() => props.name, () => (isEditing.value = false))

function start() {
	draft.value = props.comment
	isEditing.value = true
}

async function save() {
	isSaving.value = true
	try {
		await saveInternalComment(props.name, draft.value)
		isEditing.value = false
		toast.success("Saved", "Internal comment updated")
		emit("saved")
	} catch (error) {
		toast.error("Save Failed", error?.message || "Could not save internal comment")
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<section class="flex items-start gap-3 border-t border-outline-gray-1 pt-2.5" data-internal-comment>
		<p class="flex shrink-0 items-center gap-1.5 pt-0.5 text-xs font-semibold tracking-wide text-ink-gray-5 uppercase">
			<Icon name="lock" :size="12" />Internal
		</p>
		<div class="min-w-0 flex-1">
			<div v-if="!isEditing" class="flex items-start justify-between gap-2">
				<p class="text-sm leading-snug whitespace-pre-line text-ink-gray-8" :class="!comment && 'text-ink-gray-5 italic'">
					{{ comment || "No internal comment yet." }}
				</p>
				<button
					v-if="canEdit"
					type="button"
					class="flex shrink-0 items-center gap-1 rounded-sm px-1.5 py-0.5 text-xs text-accent hover:bg-surface-gray-2"
					@click="start"
				>
					<Icon name="pencil" :size="12" />{{ comment ? "Edit" : "Add" }}
				</button>
			</div>
			<template v-else>
				<textarea
					v-model="draft"
					rows="3"
					:disabled="isSaving"
					placeholder="Visible only to internal users…"
					aria-label="Internal comment"
					class="w-full rounded-sm border border-outline-gray-2 bg-surface-cards px-2 py-1.5 text-sm text-ink-gray-8 focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none"
				/>
				<div class="mt-2 flex justify-end gap-2">
					<Button variant="outline" :disabled="isSaving" @click="isEditing = false"><Icon name="close" :size="13" />Cancel</Button>
					<Button variant="solid" :loading="isSaving" @click="save"><Icon name="check" :size="13" />{{ isSaving ? "Saving…" : "Save" }}</Button>
				</div>
			</template>
		</div>
	</section>
</template>
