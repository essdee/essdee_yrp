<script setup>
import { reactive, ref } from "vue"
import { createBulkOrderCancelRequest } from "@/api/orders"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Select from "@/components/ui/Select.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useToastStore } from "@/stores/toast"
import { ORDER_CANCELLATION_REASONS, getBulkCancelMessage, getCancelFormError } from "./cancellation"

/** Fusion "Cancel N" and BulkOrderCancelDialog: one request for the full pending quantity of the selected orders. */
const props = defineProps({
	rows: { type: Array, required: true },
	tab: { type: String, default: "" },
})
const emit = defineEmits(["done"])

const toast = useToastStore()
const isOpen = ref(false)
const isSaving = ref(false)
const form = reactive({ reason: "", comments: "" })

async function submit() {
	const error = getCancelFormError(form, "Enter the cancellation details before raising the request.")
	if (error) return toast.warn(...error)
	const names = props.rows.map((row) => row.name)
	isSaving.value = true
	try {
		const result = await createBulkOrderCancelRequest(names, form.reason, form.comments.trim())
		toast.success("Cancel request created", getBulkCancelMessage(names, result.skipped))
		isOpen.value = false
		Object.assign(form, { reason: "", comments: "" })
		emit("done")
	} catch (error) {
		toast.error("Bulk cancel failed", error?.message || "Unable to create the cancel request")
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<Button v-if="tab === 'pending'" variant="danger" data-bulk-cancel @click="isOpen = true"><Icon name="ban" :size="14" />Cancel {{ rows.length }}</Button>

	<Dialog v-model:open="isOpen" :title="`Cancel ${rows.length} Pending Order(s)`" size="form">
		<p class="mb-3 text-sm text-ink-gray-6">This raises one bulk cancel request for the full pending quantity of the selected orders.</p>
		<div class="grid gap-3">
			<Select v-model="form.reason" label="Cancel Reason" placeholder="Select a reason" :options="ORDER_CANCELLATION_REASONS" />
			<Textarea v-model="form.comments" label="Comments" rows="4" required />
		</div>
		<template #footer>
			<Button variant="outline" :disabled="isSaving" @click="isOpen = false">Discard</Button>
			<Button variant="danger" :loading="isSaving" @click="submit">Raise Cancel Request</Button>
		</template>
	</Dialog>
</template>
