<script setup>
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import { getCreditConfirmLabel, getCreditDialogMessage } from "./credit"

/** Fusion ConfirmDialog "Customer Credit Warning" (warning severity) of Finish Packing Slip and the slip editor. */
defineProps({
	permission: { type: Object, default: null },
	customer: { type: String, default: "" },
	loading: Boolean,
})
const emit = defineEmits(["confirm"])
const open = defineModel("open", { type: Boolean, default: false })
</script>

<template>
	<Dialog v-model:open="open" title="Customer Credit Warning" icon="warning" size="sm">
		<p class="text-sm text-ink-gray-8" data-confirm-message>{{ getCreditDialogMessage(permission, customer) }}</p>
		<template #actions>
			<Button variant="ghost" :disabled="loading" @click="open = false">Cancel</Button>
			<Button variant="warning" :loading="loading" @click="emit('confirm')">
				<Icon name="warning" :size="14" />{{ getCreditConfirmLabel(permission) }}
			</Button>
		</template>
	</Dialog>
</template>
