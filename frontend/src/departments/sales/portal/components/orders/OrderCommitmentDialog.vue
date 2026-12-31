<script setup>
import { reactive, watch } from "vue"
import { formatCurrency, formatDate } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Input from "@/components/ui/Input.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useToastStore } from "@/stores/toast"
import { getCommitmentData, getRangeLabel, getStatusColor } from "./commitment"
import { localDateTime } from "./editor"

/** Fusion OrderCommitmentDialog: link the active payment commitment, or capture a new one, before a Draft is created. */
const props = defineProps({
	check: { type: Object, default: () => ({}) },
})
const emit = defineEmits(["confirm"])
const open = defineModel("open", { type: Boolean, default: false })
const toast = useToastStore()
const form = reactive({ commitment_date: "", commitment_amount: 0, remarks: "" })
const today = () => localDateTime().date

watch(open, (value) => value && Object.assign(form, { commitment_date: today(), commitment_amount: 0, remarks: "" }))

function confirm() {
	const { data, warning } = getCommitmentData({ activeCommitment: props.check.active_commitment, form, today: today() })
	if (warning) return toast.warn(...warning)
	open.value = false
	emit("confirm", data)
}
</script>

<template>
	<Dialog v-model:open="open" :title="check.active_commitment ? 'Active Payment Commitment' : 'Payment Commitment Required'" size="lg">
		<div class="space-y-4" data-commitment-dialog>
			<div class="grid min-w-0 gap-2 sm:grid-cols-3">
				<div class="min-w-0 rounded-md border border-surface-blue-3/30 bg-surface-blue-1 px-3 py-2">
					<span class="block text-xs text-ink-gray-5">Commitment Level</span>
					<strong class="mt-1 block text-sm break-words text-ink-blue-3">{{ check.commitment_level_label || "-" }}</strong>
				</div>
				<div class="min-w-0 rounded-md border border-outline-gray-2 bg-surface-gray-1 px-3 py-2">
					<span class="block text-xs text-ink-gray-5">Aging Range</span>
					<strong class="mt-1 block text-sm break-words text-ink-gray-9">{{ getRangeLabel(check.min_range, check.max_range) }}</strong>
				</div>
				<div class="min-w-0 rounded-md border border-outline-red-2/40 bg-surface-red-1 px-3 py-2">
					<span class="block text-xs text-ink-gray-5">Matched Outstanding</span>
					<strong class="mt-1 block text-sm break-words text-ink-red-4">{{ formatCurrency(check.matched_outstanding_amount) }}</strong>
				</div>
			</div>

			<div v-if="check.active_commitment" class="rounded-md border border-surface-amber-3 bg-surface-amber-1 p-3">
				<p class="text-sm font-semibold break-words">{{ check.active_commitment.name }} · Due {{ formatDate(check.active_commitment.commitment_date) }}</p>
				<div class="mt-2 flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-ink-gray-5">
					<span>Amount: <strong class="text-ink-gray-9">{{ formatCurrency(check.active_commitment.commitment_amount) }}</strong></span>
					<span>Processed: <strong class="text-ink-gray-9">{{ formatCurrency(check.active_commitment.processed_amount) }}</strong></span>
					<IndicatorPill :label="check.active_commitment.commitment_status" :color="getStatusColor(check.active_commitment.commitment_status)" />
				</div>
				<p class="mt-2 text-xs text-ink-gray-5">This order will be linked to the active commitment.</p>
			</div>

			<section v-if="check.last_commitments?.length">
				<h3 class="mb-2 text-sm font-semibold">Previous Commitments</h3>
				<div class="grid min-w-0 gap-2 sm:hidden">
					<article v-for="row in check.last_commitments" :key="row.name" class="min-w-0 rounded-md border border-outline-gray-2 p-3 text-xs">
						<div class="flex min-w-0 items-start justify-between gap-2">
							<strong class="min-w-0 break-words">{{ row.name }}</strong>
							<IndicatorPill :label="row.commitment_status" :color="getStatusColor(row.commitment_status)" />
						</div>
						<div class="mt-2 grid grid-cols-2 gap-2 text-ink-gray-5">
							<span>{{ formatDate(row.commitment_date) }}</span>
							<strong class="text-right text-ink-gray-9">{{ formatCurrency(row.commitment_amount) }}</strong>
							<span>Processed</span>
							<strong class="text-right text-ink-gray-9">{{ formatCurrency(row.processed_amount) }}</strong>
						</div>
						<p v-if="row.remarks" class="mt-2 break-words text-ink-gray-5">{{ row.remarks }}</p>
					</article>
				</div>
				<div class="hidden max-h-64 overflow-auto rounded-md border border-outline-gray-2 sm:block">
					<table class="w-full text-xs">
						<thead class="sticky top-0 bg-surface-gray-1 text-ink-gray-5">
							<tr>
								<th class="p-2 text-left">Date</th>
								<th class="p-2 text-right">Amount</th>
								<th class="p-2 text-right">Processed</th>
								<th class="p-2 text-left">Status</th>
								<th class="p-2 text-left">Remarks</th>
							</tr>
						</thead>
						<tbody>
							<tr v-for="row in check.last_commitments" :key="row.name" class="border-t border-outline-gray-1">
								<td class="p-2">{{ formatDate(row.commitment_date) }}</td>
								<td class="p-2 text-right">{{ formatCurrency(row.commitment_amount) }}</td>
								<td class="p-2 text-right">{{ formatCurrency(row.processed_amount) }}</td>
								<td class="p-2"><IndicatorPill :label="row.commitment_status" :color="getStatusColor(row.commitment_status)" /></td>
								<td class="p-2 text-ink-gray-5">{{ row.remarks || "-" }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</section>

			<section v-if="!check.active_commitment" class="rounded-md border border-outline-gray-2 p-3">
				<h3 class="mb-3 text-sm font-semibold">New Commitment</h3>
				<div class="grid gap-3 sm:grid-cols-2">
					<Input v-model="form.commitment_date" type="date" :min="today()" label="Commitment Date" />
					<Input v-model.number="form.commitment_amount" type="number" min="1" step="0.01" label="Commitment Amount" />
				</div>
				<Textarea v-model="form.remarks" label="Remarks" rows="3" class="mt-3" />
			</section>
		</div>
		<template #actions>
			<Button variant="outline" @click="open = false">Cancel</Button>
			<Button variant="solid" @click="confirm">{{ check.active_commitment ? "Proceed Order" : "Submit & Create Order" }}</Button>
		</template>
	</Dialog>
</template>
