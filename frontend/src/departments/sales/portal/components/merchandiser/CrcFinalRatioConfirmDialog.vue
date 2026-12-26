<script setup>
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"

/** Fusion CrcFinalRatioConfirmDialog: the final ratios a final save makes non-final. */
defineProps({
	conflicts: { type: Array, default: () => [] },
	saving: Boolean,
})
const open = defineModel("open", { type: Boolean, default: false })
const emit = defineEmits(["confirm"])
</script>

<template>
	<Dialog v-model:open="open" title="Existing Final Ratio Found" icon="warning" size="sm">
		<p class="mb-3 text-sm text-ink-gray-8">Saving as final will mark the following final ratios as non-final:</p>
		<ul class="max-h-40 space-y-1.5 overflow-auto pr-1" data-crc-conflicts>
			<li v-for="name in conflicts" :key="name" class="flex items-center gap-2">
				<span class="size-1.5 shrink-0 rounded-full bg-surface-amber-3" />
				<RouterLink :to="{ name: 'cutting-ratios-detail', params: { name } }" target="_blank" class="text-sm text-ink-blue-link tabular-nums hover:underline">{{ name }}</RouterLink>
			</li>
		</ul>
		<template #actions>
			<Button variant="outline" @click="open = false">Cancel</Button>
			<Button variant="warning" :loading="saving" @click="emit('confirm')">Confirm &amp; Save Final</Button>
		</template>
	</Dialog>
</template>
