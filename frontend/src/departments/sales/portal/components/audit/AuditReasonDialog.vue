<script setup>
import { computed, ref } from "vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Textarea from "@/components/ui/Textarea.vue"

/** A small confirmation that needs a written reason (Reopen, Mark not audited); Confirm stays off until one is given. */
const props = defineProps({
	title: { type: String, required: true },
	message: { type: String, default: "" },
	label: { type: String, default: "Confirm" },
	variant: { type: String, default: "solid" },
	placeholder: { type: String, default: "Why?" },
	isBusy: Boolean,
})
const emit = defineEmits(["close", "confirm"])
const reason = ref("")
const trimmed = computed(() => reason.value.trim())
const open = computed({ get: () => true, set: (value) => !value && !props.isBusy && emit("close") })

function confirm() {
	if (trimmed.value) emit("confirm", trimmed.value)
}
</script>

<template>
	<Dialog v-model:open="open" :title="title" size="sm">
		<div class="flex flex-col gap-3" data-audit-reason-dialog>
			<p v-if="message" class="text-sm text-ink-gray-7" data-audit-reason-message>{{ message }}</p>
			<Textarea v-model="reason" label="Reason" required rows="3" :placeholder="placeholder" :disabled="isBusy" data-audit-reason />
		</div>
		<template #actions>
			<Button variant="outline" :disabled="isBusy" @click="emit('close')">Cancel</Button>
			<Button :variant="variant" :disabled="!trimmed" :loading="isBusy" data-audit-reason-confirm @click="confirm">{{ label }}</Button>
		</template>
	</Dialog>
</template>
