<script setup>
import { computed, ref } from "vue"
import { paymentCommitments } from "@/config/lists/payment-commitments"
import FieldGrid from "@/components/detail/FieldGrid.vue"
import ListTable from "@/components/list/ListTable.vue"
import { formatCurrency, getIndicatorColor, getTotalCells } from "@/components/list/format"
import PackingSlipOrderDialog from "@/components/packing-slips/PackingSlipOrderDialog.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import { useMediaQuery } from "@/composables/useMediaQuery"

/** Fusion PaymentCommitmentDialog: commitment details, the linked order and its payment entries with a total. */
const commitment = defineModel("commitment", { type: Object, default: null })

const statusColumn = paymentCommitments.columns.find((column) => column.fieldname === "commitment_status")
const ENTRY_COLUMNS = [
	{ fieldname: "index", label: "S.No", type: "index", width: 60, align: "center" },
	{ fieldname: "payment_entry", label: "Payment Entry", type: "data", width: 200 },
	{ fieldname: "posting_date", label: "Posting Date", type: "date", width: 130 },
	{ fieldname: "amount", label: "Amount", type: "currency", width: 150 },
]
/** Phones drop S.No and narrow the rest so the amount fits the 354px sheet without a sideways scroll. */
const PHONE_ENTRY_COLUMNS = [
	{ ...ENTRY_COLUMNS[1], width: 124 },
	{ ...ENTRY_COLUMNS[2], width: 100 },
	{ ...ENTRY_COLUMNS[3], width: 130 },
]
const ENTRY_TOTALS = [{ fieldname: "amount", type: "currency", label: "Total", labelColumn: "posting_date", colon: false }]
const NO_SORT = { fieldname: "", order: "asc" }

const isDesktop = useMediaQuery("(min-width: 768px)")
const entryColumns = computed(() => (isDesktop.value ? ENTRY_COLUMNS : PHONE_ENTRY_COLUMNS))
const orderName = ref("")
const entries = computed(() => commitment.value?.payment_entries ?? [])
const footer = computed(() => (entries.value.length ? getTotalCells(ENTRY_TOTALS, entryColumns.value, entries.value) : null))
const fields = computed(() => {
	const row = commitment.value
	return [
		{ label: "Customer", value: row.customer, type: "customer", customerLabel: row.customer_name },
		{ label: "Sales Partner", value: row.sales_partner },
		{ label: "Status", value: row.commitment_status, type: "status", color: getIndicatorColor(statusColumn, row.commitment_status) },
		{ label: "Commitment Date", value: row.commitment_date, type: "date" },
		{ label: "Created By", value: row.created_by_sales_user },
		{ label: "Created On", value: row.creation, type: "datetime" },
		{ label: "Commitment Amount", value: formatCurrency(row.commitment_amount), strong: true },
		{ label: "Processed Amount", value: formatCurrency(row.processed_amount) },
		{ label: "Outstanding On Commitment", value: formatCurrency(row.outstanding_on_commitment) },
		{ label: "Remarks", value: row.remarks, wide: true },
	]
})
</script>

<template>
	<Dialog
		:open="Boolean(commitment)"
		title="Payment Commitment"
		:description="commitment?.name"
		size="lg"
		@update:open="(open) => !open && (commitment = null)"
	>
		<div v-if="commitment" class="flex flex-col gap-4" data-payment-commitment>
			<FieldGrid :fields="fields" :columns="3" />
			<section v-if="commitment.order" data-commitment-orders>
				<h3 class="mb-2 text-base font-semibold text-ink-gray-9">Linked Order</h3>
				<Button variant="outline" @click="orderName = commitment.order">{{ commitment.order }}</Button>
			</section>
			<section data-commitment-entries>
				<h3 class="mb-2 text-base font-semibold text-ink-gray-9">Payment Entries</h3>
				<div class="overflow-x-auto rounded-lg border border-outline-gray-2">
					<ListTable
						:columns="entryColumns"
						:rows="entries"
						row-key="payment_entry"
						:sort="NO_SORT"
						:clickable="false"
						:footer="footer"
						:empty-text="entries.length ? '' : 'No payment entries yet.'"
					/>
				</div>
			</section>
		</div>

		<PackingSlipOrderDialog v-if="orderName" v-model:name="orderName" />
	</Dialog>
</template>
