<script setup>
import { useTemplateRef } from "vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"

/** Fusion PackingSlipStandingInstructions: the customer's instruction must be confirmed before finishing. */
defineProps({ instructions: { type: String, default: "" } })
const confirmed = defineModel("confirmed", { type: Boolean, default: false })
const section = useTemplateRef("section")

function focusAction() {
	section.value?.scrollIntoView({ behavior: "smooth", block: "center" })
	section.value?.querySelector("button")?.focus({ preventScroll: true })
}

defineExpose({ focusAction })
</script>

<template>
	<section
		ref="section"
		class="rounded-md border p-3 transition-colors"
		:class="confirmed ? 'border-surface-green-3 bg-surface-green-1' : 'border-outline-red-2 bg-surface-red-1'"
		data-field="standing-instructions"
	>
		<h3 class="text-sm font-semibold text-ink-gray-9">Standing Instructions!</h3>
		<p class="mt-1 text-sm leading-5 whitespace-pre-wrap text-ink-gray-9">{{ instructions }}</p>
		<Button v-if="!confirmed" id="read_instruction" class="mt-3 border-surface-amber-3 bg-surface-amber-1 text-ink-amber-3" @click="confirmed = true">
			I have read and followed the above instructions
		</Button>
		<p v-else class="mt-2 flex items-center gap-1.5 text-sm font-medium text-ink-green-3">
			<Icon name="check" :size="16" />Instructions confirmed
		</p>
	</section>
</template>
