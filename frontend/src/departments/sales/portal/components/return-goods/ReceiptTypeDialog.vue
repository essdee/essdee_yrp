<script setup>
import { computed, ref, watch } from "vue"
import { updateReceiptType } from "@/api/return-goods"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Select from "@/components/ui/Select.vue"

const props = defineProps({ name: { type: String, required: true }, receiptType: { type: String, default: "" } })
const emit = defineEmits(["saved"])
const open = defineModel("open", { type: Boolean, default: false })
const value = ref("")
const busy = ref(false)
const error = ref("")
const options = ["Taxed Invoice", "Customer Receipt"]
const canSave = computed(() => options.includes(value.value) && value.value !== props.receiptType && !busy.value)

watch(open, (shown) => {
	if (shown) { value.value = props.receiptType; error.value = "" }
}, { immediate: true })

async function save() {
	if (!canSave.value) return
	busy.value = true
	error.value = ""
	try {
		await updateReceiptType(props.name, value.value)
		open.value = false
		emit("saved")
	} catch (failure) {
		error.value = failure?.message || "Failed to update Customer Receipt Type. Please try again."
	} finally {
		busy.value = false
	}
}
</script>

<template>
	<Dialog v-model:open="open" title="Edit Customer Receipt Type" size="sm">
		<div class="grid gap-3" data-receipt-type-dialog>
			<Select v-model="value" label="Customer Receipt Type" :options="options" :disabled="busy" required />
			<p class="text-sm text-ink-gray-5">You can change this until a Credit Note or Journal Entry is raised.</p>
			<p v-if="error" role="alert" class="text-sm text-ink-red-4">{{ error }}</p>
		</div>
		<template #footer>
			<Button variant="ghost" :disabled="busy" @click="open = false">Cancel</Button>
			<Button variant="solid" :loading="busy" :disabled="!canSave" @click="save">Save</Button>
		</template>
	</Dialog>
</template>
