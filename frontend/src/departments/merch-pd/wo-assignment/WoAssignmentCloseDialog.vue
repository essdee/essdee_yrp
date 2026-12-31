<template>
	<Dialog :visible="visible" modal :closable="!busy" :dismissable-mask="false" :header="`Close ${target}`" class="erp-dialog--sm" @update:visible="emit('update:visible', $event)">
		<label class="woa-close"><span class="erp-field-label">Reason<span class="erp-required-mark">*</span></span><Textarea v-model="reason" rows="3" auto-resize :invalid="Boolean(error)" aria-label="Reason" /></label>
		<Message v-if="error" severity="error" :closable="false">{{ error }}</Message>
		<template #footer><Button label="Cancel" severity="secondary" text :disabled="busy" @click="emit('update:visible', false)" /><Button label="Close" icon="pi pi-lock" severity="danger" :loading="busy" @click="confirm" /></template>
	</Dialog>
</template>

<script setup>
import Button from "primevue/button"
import Dialog from "primevue/dialog"
import Message from "primevue/message"
import Textarea from "primevue/textarea"
import { computed, ref, watch } from "vue"

const props = defineProps({ visible: Boolean, busy: Boolean, lines: { type: Array, default: () => [] } })
const emit = defineEmits(["update:visible", "close"])
const reason = ref("")
const error = ref("")
const target = computed(() => (props.lines.length === 1 ? props.lines[0].lot : "all open lines"))
watch(() => props.visible, (visible) => { if (visible) { reason.value = ""; error.value = "" } })
function confirm() {
	if (!reason.value.trim()) { error.value = "Enter a reason."; return }
	emit("close", reason.value.trim())
}
</script>

<style scoped>
.woa-close { display: grid; gap: 6px; margin-bottom: 10px; }
</style>
