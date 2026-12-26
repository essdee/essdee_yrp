<script setup>
import { reactive, ref, watch } from "vue"
import { toIsoDate } from "@/config/reports/dates"
import { formatNumber } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Input from "@/components/ui/Input.vue"
import Select from "@/components/ui/Select.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useToastStore } from "@/stores/toast"
import { ORDER_CANCELLATION_REASONS, getCancelFormError } from "./cancellation"

/** Fusion OrderCloseRequestDialog: a request to cancel the full pending quantity of the selected lines.
 * `send(reason, comments)` raises it (order detail or Pending Order Details). */
const props = defineProps({
	lineCount: { type: Number, required: true },
	totalBoxes: { type: Number, required: true },
	send: { type: Function, required: true },
})
const emit = defineEmits(["closed"])
const open = defineModel("open", { type: Boolean, default: false })

const toast = useToastStore()
const isSaving = ref(false)
const form = reactive({ reason: "", comments: "" })
const closingDate = toIsoDate(new Date())

watch(open, (value) => {
	if (!value) Object.assign(form, { reason: "", comments: "" })
})

async function submit() {
	const error = getCancelFormError(form, "Enter the reason details before closing the selected orders.")
	if (error) return toast.warn(...error)
	isSaving.value = true
	try {
		await props.send(form.reason, form.comments.trim())
		toast.success("Close request created")
		open.value = false
		emit("closed")
	} catch (error) {
		toast.error("Close request failed", error?.message || "Unable to create the request")
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<Dialog v-model:open="open" title="Close Selected Orders" size="form">
		<p class="mb-4 rounded-md border border-outline-gray-2 bg-surface-gray-1 p-3 text-sm text-ink-gray-8" data-close-summary>
			{{ lineCount }} selected line{{ lineCount === 1 ? "" : "s" }} · {{ formatNumber(totalBoxes) }} total boxes
		</p>
		<div class="grid gap-3">
			<Input :model-value="closingDate" type="date" label="Closing Date" disabled />
			<Select v-model="form.reason" label="Cancel Reason" placeholder="Select a reason" :options="ORDER_CANCELLATION_REASONS" />
			<Textarea v-model="form.comments" label="Comments" rows="4" required />
		</div>
		<template #footer>
			<Button variant="outline" :disabled="isSaving" @click="open = false">Discard</Button>
			<Button variant="danger" :loading="isSaving" @click="submit">Close Selected Orders</Button>
		</template>
	</Dialog>
</template>
