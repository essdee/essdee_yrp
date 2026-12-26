<script setup>
import { computed, ref } from "vue"
import { createPickupManifest, requestInvoices } from "@/api/packing-slips"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import { can } from "@/permissions"
import { useToastStore } from "@/stores/toast"
import PackingSlipSummaryDialog from "./PackingSlipSummaryDialog.vue"

/** Fusion PackingSlipListView header actions for the selected rows. */
const props = defineProps({
	rows: { type: Array, required: true },
	tab: { type: String, default: "" },
})
const emit = defineEmits(["done"])

const toast = useToastStore()
const isSummaryOpen = ref(false)
const isBusy = ref(false)
const confirmation = ref(null)
const names = computed(() => props.rows.map((row) => row.name))
const canShowSummary = computed(() => props.tab === "packing_initiated")
const canRequestInvoice = computed(() => props.tab === "packing_completed" && can("components.packingSlipCommercialActions.bulkInvoice"))
const canCreateManifest = computed(() => props.tab === "invoiced" && can("components.packingSlipCommercialActions.createManifest"))

const CONFIRMATIONS = {
	invoice: ["Request Invoices", (count) => `Request invoices for ${count} packing slips?`],
	draft: ["Request Draft Billing", (count) => `Generate draft invoices for ${count} packing slips?`],
	manifest: ["Create Pickup Manifest", (count) => `Create a pickup manifest for ${count} packing slips?`],
}

function confirm(action) {
	if (!names.value.length) return toast.warn("Select Packing Slips", "Select at least one packing slip")
	const unsubmitted = action === "manifest" && props.rows.find((row) => row.bill_status !== "Submitted")
	if (unsubmitted) return toast.warn("Invoice Not Submitted", `${unsubmitted.name} does not have a submitted invoice`)
	const [title, message] = CONFIRMATIONS[action]
	confirmation.value = { action, title, message: message(names.value.length) }
}

async function submit(action) {
	if (action === "manifest") {
		await createPickupManifest(names.value)
		toast.success("Manifest Created", "Pickup manifest created successfully")
		return []
	}
	const response = await requestInvoices(names.value, action === "draft")
	const results = response.results ?? []
	const skipped = results.filter((row) => !row.queued)
	const queued = results.filter((row) => row.queued).length
	const message = `${queued} packing slips queued; ${skipped.length} skipped.`
	if (skipped.length) toast.warn("Some packing slips were skipped", `${message} ${skipped.map((row) => `${row.ps}: ${row.reason}`).join("; ")}`)
	else toast.success(action === "draft" ? "Draft Billing Requested" : "Invoices Requested", message)
	return skipped.map((row) => row.ps)
}

async function run() {
	isBusy.value = true
	try {
		const retained = await submit(confirmation.value.action)
		confirmation.value = null
		emit("done", { retained })
	} catch (error) {
		toast.error("Bulk Action Failed", error?.message || "Could not complete bulk action")
	} finally {
		isBusy.value = false
	}
}
</script>

<template>
	<div class="flex flex-wrap items-center justify-end gap-2" data-bulk-actions>
		<span class="text-xs text-ink-gray-5">{{ rows.length }} selected</span>
		<Button v-if="canShowSummary" variant="outline" @click="isSummaryOpen = true"><Icon name="orders" :size="14" />Show Summary</Button>
		<Button v-if="canRequestInvoice" variant="solid" @click="confirm('invoice')"><Icon name="receipt" :size="14" />Request Invoice</Button>
		<Button v-if="canRequestInvoice" variant="outline" @click="confirm('draft')">Draft Billing</Button>
		<Button v-if="canCreateManifest" variant="solid" data-create-manifest @click="confirm('manifest')"><Icon name="truck" :size="14" />Pickup Manifest</Button>
	</div>

	<Dialog :open="Boolean(confirmation)" :title="confirmation?.title ?? ''" :description="confirmation?.message ?? ''" @update:open="(open) => !open && (confirmation = null)">
		<template #actions>
			<Button variant="ghost" :disabled="isBusy" @click="confirmation = null">Cancel</Button>
			<Button variant="solid" :loading="isBusy" @click="run">Confirm</Button>
		</template>
	</Dialog>
	<PackingSlipSummaryDialog v-model:open="isSummaryOpen" :packing-slips="names" />
</template>
