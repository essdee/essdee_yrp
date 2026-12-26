<script setup>
import { computed, reactive, ref, watch } from "vue"
import { useRouter } from "vue-router"
import { searchTransports } from "@/api/orders"
import * as api from "@/api/packing-slips"
import { localDateTime } from "@/components/orders/editor"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { can } from "@/permissions"
import { useToastStore } from "@/stores/toast"
import { getWorkflowActions, isCancelKeepingInvoice } from "./workflow"

/** Fusion PackingSlipWorkflowActions: state buttons, their dialogs and confirmations. */
const props = defineProps({ detail: { type: Object, required: true } })
const emit = defineEmits(["changed"])

const router = useRouter()
const toast = useToastStore()
const busy = ref(false)
const dialog = ref("")
const form = reactive({})
const confirmation = reactive({ open: false, action: "", title: "", message: "", warning: false })

const actions = computed(() => getWorkflowActions(props.detail, can))
const name = computed(() => props.detail.name)
const addressFilters = computed(() => [
	["Dynamic Link", "link_doctype", "=", "Customer"],
	["Dynamic Link", "link_name", "=", props.detail.customer],
])
const DIALOG_TITLES = {
	complete: "Complete Packing",
	transport: "Change Transporter",
	address: "Change Delivery Address",
	delivery: "Delivery Details",
	lr: "Update LR Details",
	cancel: "Cancel Packing Slip",
}
const dialogOpen = computed({
	get: () => Boolean(dialog.value),
	set: (open) => {
		if (!open) dialog.value = ""
	},
})

watch(dialog, (value) => {
	for (const key of Object.keys(form)) delete form[key]
	if (value === "transport") form.transport = props.detail.transport || ""
	if (value === "address") form.address = props.detail.delivery_address || ""
	if (value === "delivery") form.deliveryDate = localDateTime().date
	if (value === "lr") {
		Object.assign(form, {
			lrNumber: props.detail.lr_number || "",
			freightAmount: props.detail.freight_amount || 0,
			lrDate: props.detail.lr_date || "",
			courierDate: props.detail.bill_copy_courier_date || "",
			trackingNumber: props.detail.bill_copy_courier_tracking_number || "",
			courierProvider: props.detail.bill_copy_courier_provider || "",
		})
	}
})

async function run(request, successMessage) {
	busy.value = true
	try {
		await request()
		toast.success("Packing Slip Updated", successMessage)
		dialog.value = ""
		emit("changed")
	} catch (error) {
		toast.error("Action Failed", error?.message || "Unable to update packing slip")
	} finally {
		busy.value = false
	}
}

function submitDialog() {
	const ps = name.value
	if (dialog.value === "complete") {
		if (!form.user) return toast.warn("Required", "Select who completed the packing.")
		return run(() => api.completePacking(ps, form.user), `${ps} packing completed`)
	}
	if (dialog.value === "transport") {
		if (!form.transport) return toast.warn("Required", "Select a transporter.")
		return run(() => api.changeTransport(ps, form.transport), `${ps} transporter updated`)
	}
	if (dialog.value === "address") {
		if (!form.address) return toast.warn("Required", "Select a delivery address.")
		return run(() => api.changeAddress(ps, form.address), `${ps} delivery address updated`)
	}
	if (dialog.value === "delivery") {
		if (!form.deliveryDate) return toast.warn("Required", "Select a delivery date.")
		return run(() => api.deliver(ps, form.deliveryDate, form.remarks || ""), `${ps} marked delivered`)
	}
	if (dialog.value === "lr") {
		if (!String(form.lrNumber || "").trim()) return toast.warn("Required", "Enter an LR number.")
		if (Number(form.freightAmount || 0) <= 0) return toast.warn("Required", "Enter a valid freight amount.")
		const values = {
			lr_number: form.lrNumber,
			freight_amount: Number(form.freightAmount),
			lr_date: form.lrDate || null,
			courier_date: form.courierDate || null,
			courier_tracking_no: form.trackingNumber || "",
			courier_provider: form.courierProvider || "",
		}
		return run(() => api.updateLr(ps, values), `${ps} LR details updated`)
	}
	if (dialog.value === "cancel") {
		if (!String(form.reason || "").trim()) return toast.warn("Required", "Enter a cancellation reason.")
		return run(() => api.cancelPackingSlip(ps, form.reason), `${ps} cancelled`)
	}
}

/** Fusion ConfirmDialog texts; Request Invoice uses its warning severity (amber icon and button). */
const CONFIRMATIONS = {
	initiate: ["Initiate Packing", (ps) => `Are you sure you want to initiate packing for ${ps}?`],
	invoice: ["Request Invoice", (ps) => `Are you sure you want to request an invoice for ${ps}?`, true],
	pod: ["Confirm POD Receipt", (ps) => `Are you sure you want to mark proof of delivery as received for ${ps}?`],
}

function requestConfirmation(action) {
	const [title, message, warning = false] = CONFIRMATIONS[action]
	Object.assign(confirmation, { open: true, action, title, message: message(name.value), warning })
}

async function runConfirmed() {
	const ps = name.value
	const action = confirmation.action
	confirmation.open = false
	if (action === "initiate") await run(() => api.initiatePacking(ps), `${ps} packing initiated`)
	else if (action === "invoice") await run(() => api.requestInvoices([ps]), `Invoice requested for ${ps}`)
	else if (action === "pod") await run(() => api.markPodReceived(ps), `${ps} POD marked received`)
}

function openEdit() {
	router.push({ name: "packing-slip-edit", params: { name: name.value } })
}

function openCarton() {
	router.push({ name: "packing-slip-cartons", params: { name: name.value } })
}
</script>

<template>
	<div v-if="actions.length" class="contents" data-workflow-actions>
		<Button v-if="actions.includes('edit')" variant="outline" @click="openEdit">Edit</Button>
		<Button v-if="actions.includes('editCarton')" variant="outline" @click="openCarton">Edit Carton</Button>
		<Button v-if="actions.includes('initiate')" variant="solid" :loading="busy" @click="requestConfirmation('initiate')">Initiate Packing</Button>
		<Button v-if="actions.includes('complete')" variant="solid" @click="dialog = 'complete'">Complete Packing</Button>
		<Button v-if="actions.includes('requestInvoice')" variant="solid" :loading="busy" @click="requestConfirmation('invoice')">Request Invoice</Button>
		<Button v-if="actions.includes('changeDelivery')" variant="outline" @click="dialog = 'transport'">Change Transporter</Button>
		<Button v-if="actions.includes('changeDelivery')" variant="outline" @click="dialog = 'address'">Change Address</Button>
		<Button v-if="actions.includes('updateLr')" variant="outline" @click="dialog = 'lr'">Update LR</Button>
		<Button v-if="actions.includes('deliver')" variant="solid" data-deliver @click="dialog = 'delivery'">Deliver</Button>
		<Button v-if="actions.includes('updatePod')" variant="solid" :loading="busy" @click="requestConfirmation('pod')">POD Received</Button>
		<Button v-if="actions.includes('cancel')" variant="outline" class="border-outline-red-2 text-ink-red-4" @click="dialog = 'cancel'">Cancel</Button>
	</div>

	<Dialog v-model:open="dialogOpen" :title="DIALOG_TITLES[dialog] ?? 'Cancel Packing Slip'" size="form">
		<div class="grid gap-x-3 gap-y-2.5 sm:grid-cols-2" data-workflow-dialog>
			<LinkInput v-if="dialog === 'complete'" v-model="form.user" label="Packing Completed By" doctype="EYP Packing User" />
			<LinkInput v-if="dialog === 'transport'" v-model="form.transport" label="Transporter" doctype="SD Transport" :search="searchTransports" />
			<LinkInput v-if="dialog === 'address'" v-model="form.address" label="Delivery Address" doctype="Address" :filters="addressFilters" />
			<template v-if="dialog === 'delivery'">
				<Input v-model="form.deliveryDate" type="date" label="Delivery Date" required />
				<Textarea v-model="form.remarks" label="Remarks" rows="3" />
			</template>
			<template v-if="dialog === 'lr'">
				<Input v-model="form.lrNumber" label="LR Number" required />
				<Input v-model="form.freightAmount" type="number" label="Freight Amount" required />
				<Input v-model="form.lrDate" type="date" label="Transport Receipt Date" />
				<Input v-model="form.courierDate" type="date" label="Bill Copy Courier Date" />
				<Input v-model="form.trackingNumber" label="Courier Tracking Number" />
				<Input v-model="form.courierProvider" label="Courier Provider" />
			</template>
			<p v-if="dialog === 'cancel' && isCancelKeepingInvoice(detail)" class="col-span-full rounded bg-surface-amber-1 px-3 py-2 text-sm text-ink-amber-3" data-cancel-warning>
				Stock returns to the warehouse. Invoice {{ detail.invoice_no || "" }} stays unchanged and the order quantity becomes pending again.
			</p>
			<Textarea v-if="dialog === 'cancel'" v-model="form.reason" class="col-span-full" label="Cancellation Reason" rows="4" />
		</div>
		<template #footer>
			<Button variant="outline" :disabled="busy" @click="dialog = ''">Close</Button>
			<Button :variant="dialog === 'cancel' ? 'danger' : 'solid'" :loading="busy" @click="submitDialog">Submit</Button>
		</template>
	</Dialog>

	<Dialog v-model:open="confirmation.open" :title="confirmation.title" :icon="confirmation.warning ? 'warning' : ''" size="sm">
		<p class="text-sm text-ink-gray-8" data-confirm-message>{{ confirmation.message }}</p>
		<template #actions>
			<Button variant="ghost" :disabled="busy" @click="confirmation.open = false">Cancel</Button>
			<Button :variant="confirmation.warning ? 'warning' : 'solid'" :loading="busy" @click="runConfirmed">
				<Icon v-if="confirmation.warning" name="warning" :size="14" />Confirm
			</Button>
		</template>
	</Dialog>
</template>
