<script setup>
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"

defineProps({
	title: { type: String, required: true },
	message: { type: String, default: "" },
	actionLabel: { type: String, default: "" },
	tone: { type: String, default: "neutral" },
})

defineEmits(["action"])
</script>

<template>
	<div class="flex flex-col items-center gap-2 px-4 py-16 text-center" :role="tone === 'error' ? 'alert' : undefined">
		<Icon v-if="tone === 'error'" name="alert" :size="20" class="text-ink-red-4" />
		<p class="text-base font-medium text-ink-gray-8">{{ title }}</p>
		<p v-if="message" class="max-w-sm text-sm text-ink-gray-5">{{ message }}</p>
		<Button v-if="actionLabel" variant="subtle" class="mt-1" @click="$emit('action')">{{ actionLabel }}</Button>
	</div>
</template>
