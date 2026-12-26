<script setup>
import { ref, watch } from "vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import { useToastStore } from "@/stores/toast"
import DiscountRowsTable from "./DiscountRowsTable.vue"
import { buildDiscountRows, getFreightError, newDiscountRow, splitDiscounts } from "./discounts"

/** Fusion "Finalize Discounts" (Order Process) and "Review Packing Slip Discounts" (editor): freight per carton
 * and the discount lines; Confirm emits the finalized rows. */
const props = defineProps({
	title: { type: String, required: true },
	loading: Boolean,
	rows: { type: Array, default: () => [] },
	applyFreightCharges: Boolean,
	requireFreight: Boolean,
	suggestedPerCarton: { type: Number, default: 0 },
	addLabel: { type: String, default: "Add Discount" },
	confirmLabel: { type: String, default: "Confirm Discounts" },
	percentLabel: { type: String, default: "Percentage" },
})
const emit = defineEmits(["confirm"])
const open = defineModel("open", { type: Boolean, default: false })

const toast = useToastStore()
const editableRows = ref([])
const freightPerCarton = ref(0)

watch(
	[open, () => props.rows, () => props.suggestedPerCarton],
	() => {
		if (!open.value) return
		const split = splitDiscounts(props.rows, props.suggestedPerCarton)
		editableRows.value = split.rows
		freightPerCarton.value = split.freightPerCarton
	},
	{ immediate: true },
)

function confirm() {
	const error = getFreightError({ applyFreight: props.applyFreightCharges, requireFreight: props.requireFreight, freightPerCarton: freightPerCarton.value })
	if (error) return toast.warn(...error)
	emit("confirm", buildDiscountRows(editableRows.value, { applyFreight: props.applyFreightCharges, freightPerCarton: freightPerCarton.value }))
}

const section = "min-w-0 rounded-md border border-outline-gray-2 p-3"
</script>

<template>
	<Dialog v-model:open="open" :title="title" size="lg">
		<p v-if="loading" class="p-8 text-center text-sm text-ink-gray-5" aria-busy="true">Loading discounts…</p>
		<div v-else class="grid min-w-0 gap-4" data-discounts-dialog>
			<section v-if="applyFreightCharges" :class="section" data-freight>
				<h3 class="text-sm font-semibold text-ink-gray-9">Freight Charges</h3>
				<label class="mt-2 flex max-w-xs flex-col gap-1.5 text-[13px] font-medium text-ink-gray-5">
					<span>Freight per Carton<span v-if="requireFreight" class="text-ink-red-4"> *</span></span>
					<input
						v-model.number="freightPerCarton"
						type="number"
						min="0"
						step="0.01"
						class="h-control rounded-sm border border-outline-gray-2 bg-surface-cards px-2 text-sm text-ink-gray-8 focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none"
						data-freight-per-carton
					/>
				</label>
			</section>
			<section :class="section">
				<div class="mb-2 flex items-center justify-between gap-2">
					<h3 class="text-sm font-semibold text-ink-gray-9">Discounts</h3>
					<Button variant="outline" @click="editableRows = [...editableRows, newDiscountRow()]"><Icon name="plus" :size="14" />{{ addLabel }}</Button>
				</div>
				<DiscountRowsTable v-model:rows="editableRows" :percent-label="percentLabel" />
			</section>
		</div>
		<template #footer>
			<Button variant="outline" @click="open = false">Cancel</Button>
			<Button variant="solid" :disabled="loading" @click="confirm">{{ confirmLabel }}</Button>
		</template>
	</Dialog>
</template>
