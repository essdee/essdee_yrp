<script setup>
import { computed, ref, watch } from "vue"
import { getInvoicePdfUrl } from "@/api/invoices"
import { getEwaybillPdfUrl, getPackingSlipInvoice } from "@/api/packing-slips"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import PrintPreview from "./PrintPreview.vue"
import { createEwaybillLoader } from "./invoice"

/** Legacy SalesInvoiceDialog for a packing slip: its live invoice's default print format with PDF, e-Waybill and zoom. */
const props = defineProps({ packingSlip: { type: String, default: "" }, expectedInvoice: { type: String, default: "" } })
const open = defineModel("open", { type: Boolean, default: false })

const { data, isLoading, error, load } = useDetailLoader(getPackingSlipInvoice, "Could not load invoice")
const invoiceName = computed(() => data.value?.invoice.name ?? "")
const isEwaybillOpen = ref(false)
const ewaybill = createEwaybillLoader()

function openPdf(url) {
	window.open(url, "_blank", "noopener")
}

async function viewEwaybill() {
	isEwaybillOpen.value = true
	if (!(await ewaybill.load(props.packingSlip, data.value.invoice.ewaybill))) isEwaybillOpen.value = false
}

watch(
	() => [open.value, props.packingSlip],
	([isOpen, name], previous) => {
		if (name !== previous?.[1]) {
			isEwaybillOpen.value = false
			ewaybill.reset()
		}
		if (isOpen && name) load(name)
	},
	{ immediate: true },
)
</script>

<template>
	<Dialog v-model:open="open" :title="invoiceName ? `Invoice — ${invoiceName}` : 'Invoice'" size="full">
		<p v-if="isLoading" class="py-10 text-center text-sm text-ink-gray-5" aria-busy="true">Loading invoice…</p>
		<p v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-3 text-sm text-ink-red-4" role="alert">{{ error }}</p>
		<p v-else-if="expectedInvoice && invoiceName !== expectedInvoice" role="alert">The linked invoice {{ expectedInvoice }} is no longer the current invoice for this packing slip.</p>
		<div v-else-if="data" class="flex h-full min-h-0 flex-col gap-3" data-invoice-preview>
			<PrintPreview v-if="data.html" :html="data.html" :print-style="data.style">
				<template #actions>
					<Button variant="outline" data-invoice-pdf @click="openPdf(getInvoicePdfUrl(invoiceName))">Invoice PDF</Button>
					<template v-if="data.can_view_ewaybill">
						<Button variant="outline" @click="viewEwaybill">View E-Waybill</Button>
						<Button variant="outline" @click="openPdf(getEwaybillPdfUrl(packingSlip))">E-Waybill PDF</Button>
					</template>
				</template>
			</PrintPreview>
			<p v-else class="rounded-md border border-outline-gray-2 p-3 text-sm text-ink-gray-6">No print format is available for this invoice.</p>
		</div>
		<template #footer>
			<Button variant="outline" @click="open = false">Close</Button>
		</template>
	</Dialog>

	<Dialog v-if="data?.can_view_ewaybill" v-model:open="isEwaybillOpen" :title="`E-Waybill — ${data.invoice.ewaybill}`" size="full">
		<p v-if="!ewaybill.preview.value" class="py-10 text-center text-sm text-ink-gray-5">Loading e-Waybill…</p>
		<PrintPreview v-else-if="ewaybill.preview.value.html" :html="ewaybill.preview.value.html" :print-style="ewaybill.preview.value.style" label="E-Waybill" />
	</Dialog>
</template>
