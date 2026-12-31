<script setup>
import { computed, reactive, ref, watch } from "vue"
import { saveChecklist } from "@/api/return-goods"
import { formatDate } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import { useToastStore } from "@/stores/toast"
import { checklistCurrency as formatCurrency, checklistSignedAmount as signedAmount, downloadChecklist } from "./checklist"
import { getChecklistTotals, parseCustomRows } from "./return-goods"

/** Fusion ChecklistDialog: the return's facts, its reason and supply checks, the party bill against the
 * Credit Note and the differences that explain the gap. */
const FIELDS = [
	"checklist_reason",
	"checklist_party_bill_value",
	"checklist_ewaybill",
	"checklist_delay_in_supply",
	"checklist_cut_size_supply",
	"checklist_order_type",
	"checklist_tax_amount",
]
const props = defineProps({ detail: { type: Object, required: true } })
const emit = defineEmits(["saved"])
const open = defineModel("open", { type: Boolean, default: false })
const toast = useToastStore()
const form = reactive({})
const customRows = ref([])
const isSaving = ref(false)
const isCapturing = ref(false)
const checklist = ref(null)

async function screenshot() {
	if (isCapturing.value || !checklist.value) return
	isCapturing.value = true
	try { await downloadChecklist(checklist.value, props.detail) }
	catch (error) { toast.error("Screenshot failed", error?.message) }
	finally { isCapturing.value = false }
}
const totals = computed(() => getChecklistTotals(props.detail, form, customRows.value))
const debitNoDate = computed(() => [props.detail.customer_doc_no, props.detail.customer_doc_date && formatDate(props.detail.customer_doc_date)].filter(Boolean).join("/") || "-")
const facts = computed(() => [
	["Party Name", props.detail.customer_name],
	["City", props.detail.city],
	["State", props.detail.sales_partner],
	["LR No", props.detail.lr_number],
])
const label = "border border-outline-gray-2 bg-surface-gray-1 px-2 py-1.5 text-left text-xs font-medium text-ink-gray-6"
const value = "border border-outline-gray-2 px-2 py-1.5 text-sm"
const input = "h-control w-full rounded-sm border border-outline-gray-2 bg-surface-cards px-2 text-sm focus:border-accent focus:outline-none"

function reset() {
	for (const field of FIELDS) form[field] = props.detail[field] ?? ""
	form.checklist_ewaybill = props.detail.checklist_ewaybill || props.detail.ewaybill_no || ""
	customRows.value = parseCustomRows(props.detail.checklist_custom_rows)
}

async function save() {
	isSaving.value = true
	try {
		await saveChecklist(props.detail.name, {
			...form,
			checklist_party_bill_value: Number(form.checklist_party_bill_value) || 0,
			checklist_tax_amount: Number(form.checklist_tax_amount) || 0,
			checklist_custom_rows: JSON.stringify(customRows.value.filter((row) => row.label)),
		})
		toast.success("Checklist saved")
		emit("saved")
	} catch (error) {
		toast.error(error?.message || "Checklist was not saved")
	} finally {
		isSaving.value = false
	}
}

watch(open, (isOpen) => isOpen && reset())
</script>

<template>
	<Dialog v-model:open="open" title="Return Goods Checklist" icon="check" size="lg">
		<div ref="checklist" class="flex flex-col gap-4" data-checklist>
			<table class="w-full border-collapse">
				<tbody>
					<tr v-for="[name, text] in facts" :key="name"><th :class="label">{{ name }}</th><td :class="value">{{ text || "-" }}</td></tr>
					<tr><th :class="label">E Way Bill No</th><td :class="value"><input v-model="form.checklist_ewaybill" :class="input" :placeholder="detail.ewaybill_no || '-'" /></td></tr>
					<tr><th :class="label">Debit No/ Date</th><td :class="value">{{ debitNoDate }}</td></tr>
					<tr><th :class="label">Transport</th><td :class="value">{{ detail.transport || "-" }}</td></tr>
					<tr><th :class="label">No Of Carton</th><td :class="value">{{ detail.no_of_cartons || "-" }}</td></tr>
					<tr><th :class="label" class="font-bold">Reason For Return</th><td :class="value"><textarea v-model="form.checklist_reason" :class="input" placeholder="Enter reason..." /></td></tr>
					<tr><th :class="label" class="font-bold">CN No/ Date</th><td :class="value">{{ detail.credit_note || "-" }}</td></tr>
					<tr v-for="[field, name, options] in [['checklist_delay_in_supply', 'Delay In Supply', ['Yes', 'No']], ['checklist_cut_size_supply', 'Cut Size Supply', ['Yes', 'No']], ['checklist_order_type', 'Orders', ['Primary', 'Secondary']]]" :key="field">
						<th :class="label">{{ name }}</th>
						<td :class="value">
							<span class="flex gap-4">
								<label v-for="option in options" :key="option" class="flex items-center gap-1"><input v-model="form[field]" type="radio" :value="option" :name="field" />{{ option }}</label>
							</span>
						</td>
					</tr>
					<tr><th :class="label" class="font-bold">Party Bill Value</th><td :class="value"><input v-model.number="form.checklist_party_bill_value" data-capture-format="currency" type="number" :class="input" /></td></tr>
					<tr><th :class="label" class="font-bold">Items Value</th><td :class="value" class="text-right tabular-nums">{{ formatCurrency(totals.itemsTotal) }}</td></tr>
					<tr><th :class="label">Less: Deductions</th><td :class="value" class="text-right tabular-nums">{{ formatCurrency(totals.totalDeductions) }}</td></tr>
					<tr><th :class="label" class="font-bold">CN Value</th><td :class="value" class="text-right font-bold tabular-nums">{{ formatCurrency(totals.finalCnValue) }}</td></tr>
					<tr><th :class="label">Tax Amount</th><td :class="value">{{ formatCurrency(totals.taxAmount) }}</td></tr>
					<tr><th :class="label" class="font-bold">CN Grand Total</th><td :class="value" class="text-right font-bold tabular-nums">{{ formatCurrency(totals.grandTotal) }}</td></tr>
				</tbody>
			</table>

			<table class="w-full border-collapse text-sm" data-differences>
				<thead>
					<tr class="bg-surface-gray-2 text-xs">
						<th class="w-12 border border-outline-gray-2 px-2 py-1.5 text-left">S.No</th>
						<th class="border border-outline-gray-2 px-2 py-1.5 text-left">Differences Category</th>
						<th class="w-36 border border-outline-gray-2 px-2 py-1.5 text-right">Amount</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="(row, index) in detail.deductions" :key="`deduction-${index}`">
						<td :class="value">{{ index + 1 }}</td><td :class="value">{{ row.deduction_type }}</td><td :class="value" class="text-right tabular-nums">{{ signedAmount(row.amount) }}</td>
					</tr>
					<tr v-for="(row, index) in customRows" :key="`custom-${index}`">
						<td :class="value">{{ detail.deductions.length + index + 1 }}</td>
						<td :class="value"><input v-model="row.label" :class="input" placeholder="Category" /></td>
						<td :class="value">
							<span class="flex items-center gap-1">
								<input v-model.number="row.amount" data-capture-format="signed" type="number" :class="input" class="text-right" />
								<Button variant="ghost" aria-label="Remove row" @click="customRows.splice(index, 1)"><Icon name="trash" :size="13" /></Button>
							</span>
						</td>
					</tr>
					<tr data-screenshot-hide>
						<td :class="value" colspan="2"><Button variant="ghost" @click="customRows.push({ label: '', amount: 0 })"><Icon name="plus" :size="13" />Add Row</Button></td>
						<td :class="value" />
					</tr>
					<tr class="font-bold"><td :class="value" colspan="2" class="text-right">Total</td><td :class="value" class="text-right tabular-nums">{{ formatCurrency(totals.totalDeductions) }}</td></tr>
					<tr class="font-bold"><td :class="value" colspan="2" class="text-right">Difference</td><td :class="value" class="text-right tabular-nums">{{ formatCurrency(totals.difference) }}</td></tr>
				</tbody>
			</table>
		</div>
		<template #footer>
			<Button variant="outline" :loading="isCapturing" @click="screenshot"><Icon name="camera" :size="14" />Screenshot</Button>
			<Button variant="outline" @click="open = false">Close</Button>
			<Button variant="solid" :loading="isSaving" @click="save"><Icon name="save" :size="14" />Save</Button>
		</template>
	</Dialog>
</template>
