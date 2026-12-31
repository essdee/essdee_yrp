<script setup>
import { computed, ref, watch } from "vue"
import { approveReturnGoods, getApprovalPreview, rejectReturnGoods } from "@/api/return-goods"
import { formatCurrency, formatNumber } from "@/components/list/format"
import ItemSizeGridSection from "@/components/detail/grid/ItemSizeGridSection.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useItemSizesStore } from "@/stores/item-sizes"
import { useToastStore } from "@/stores/toast"
import { signedAmount } from "./return-goods"

/** Fusion ApprovalPreviewDialog: rows in their own and the billing UOM, the CN values, Approve or Reject. */
const props = defineProps({ name: { type: String, required: true } })
const emit = defineEmits(["done"])
const open = defineModel("open", { type: Boolean, default: false })
const toast = useToastStore()
const itemSizes = useItemSizesStore()
const preview = ref(null)
const isLoading = ref(false)
const isBusy = ref(false)
const rejectMode = ref(false)
const reason = ref("")
const billingColumns = computed(() => {
	const uom = preview.value?.items[0]?.billing_uom ?? ""
	return [
		{ key: "billing", label: `Billing ${uom}`.trim(), width: 80 },
		{ key: "rate", label: `Rate / ${uom}`, width: 96 },
		{ key: "amount", label: "Amount", width: 104 },
	]
})
const sum = (values) => Object.values(values ?? {}).reduce((total, value) => total + Number(value || 0), 0)

async function load() {
	isLoading.value = true
	preview.value = null
	try {
		const [result] = await Promise.all([getApprovalPreview(props.name), itemSizes.ensureLoaded()])
		preview.value = { ...result, grid: itemSizes.withSizes(result.grid) }
	} catch (error) {
		toast.error("Error", error?.message || "Failed to load approval preview")
	} finally {
		isLoading.value = false
	}
}

async function act(approve) {
	if (!approve && !reason.value.trim()) return toast.error("Error", "Please provide a rejection reason")
	isBusy.value = true
	try {
		if (approve) await approveReturnGoods(props.name)
		else await rejectReturnGoods(props.name, reason.value.trim())
		toast.success(approve ? "Approved" : "Rejected", `Return Goods ${props.name} has been ${approve ? "approved" : "rejected"}`)
		open.value = false
		emit("done")
	} catch (error) {
		toast.error(approve ? "Approval Failed" : "Rejection Failed", error?.message || `Failed to ${approve ? "approve" : "reject"}`)
	} finally {
		isBusy.value = false
	}
}

watch(open, (value) => {
	if (!value) return
	rejectMode.value = false
	reason.value = ""
	load()
})
</script>

<template>
	<Dialog v-model:open="open" title="Approval Preview" icon="shieldCheck" size="document">
		<p v-if="isLoading" class="py-8 text-center text-sm text-ink-gray-5">Loading approval preview…</p>
		<div v-else-if="preview" class="flex flex-col gap-3" data-approval-preview>
			<ItemSizeGridSection :grid="preview.grid" :trailing-columns="billingColumns" :sortable="false" compact>
				<template #trailing="{ group, column }">
					<template v-if="column.key === 'billing'">{{ formatNumber(sum(group.billing)) }}</template>
					<template v-else-if="column.key === 'rate'">{{ formatCurrency(sum(group.billing) ? sum(group.amount) / sum(group.billing) : 0) }}</template>
					<template v-else>{{ formatCurrency(sum(group.amount)) }}</template>
				</template>
			</ItemSizeGridSection>
			<dl class="grid gap-1.5 rounded-md border border-outline-gray-2 p-3 text-sm">
				<div class="flex justify-between"><dt class="text-ink-gray-5">CN Value (before deductions)</dt><dd class="tabular-nums">{{ formatCurrency(preview.cn_value) }}</dd></div>
				<p class="text-xs font-semibold tracking-wide text-ink-gray-5 uppercase">Deductions</p>
				<div v-for="(row, index) in preview.deductions" :key="index" class="flex justify-between">
					<dt>{{ row.deduction_type }}</dt><dd class="tabular-nums">{{ signedAmount(row.amount) }}</dd>
				</div>
				<div class="flex justify-between"><dt class="text-ink-gray-5">Total Deductions</dt><dd class="tabular-nums">{{ signedAmount(preview.total_deductions) }}</dd></div>
				<div class="flex justify-between font-semibold"><dt>Estimated Final CN Value</dt><dd class="tabular-nums">{{ formatCurrency(preview.final_cn_value) }}</dd></div>
				<div class="flex justify-between font-semibold">
					<dt>Estimated CN Total <span class="text-xs font-normal text-ink-gray-5">(incl. tax)</span></dt>
					<dd class="tabular-nums">{{ formatCurrency(preview.final_cn_value + preview.checklist_tax_amount) }}</dd>
				</div>
			</dl>
			<Textarea v-if="rejectMode" v-model="reason" label="Rejection Reason" rows="3" placeholder="Please provide a reason for rejection..." />
		</div>
		<template #footer>
			<Button variant="ghost" @click="open = false">Cancel</Button>
			<template v-if="!rejectMode">
				<Button variant="danger-outline" :disabled="isBusy || !preview" @click="rejectMode = true">Reject</Button>
				<Button variant="solid" :loading="isBusy" :disabled="!preview" @click="act(true)">Approve</Button>
			</template>
			<template v-else>
				<Button variant="outline" :disabled="isBusy" @click="rejectMode = false">Back</Button>
				<Button variant="danger" :loading="isBusy" :disabled="!reason.trim()" @click="act(false)">Confirm Reject</Button>
			</template>
		</template>
	</Dialog>
</template>
