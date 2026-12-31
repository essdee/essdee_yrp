<script setup>
import { computed, ref, watch } from "vue"
import { createExchangePackingSlip } from "@/api/return-goods"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import { useToastStore } from "@/stores/toast"

/** Fusion ExchangeDialog of a Bill Shift: the new customer, its delivery address and the exchange price. */
const props = defineProps({ name: { type: String, required: true } })
const emit = defineEmits(["done"])
const open = defineModel("open", { type: Boolean, default: false })
const toast = useToastStore()
const customer = ref("")
const address = ref("")
const priceSource = ref("return_cn")
const isBusy = ref(false)
const canSubmit = computed(() => Boolean(customer.value && address.value && !isBusy.value))
const addressFilters = computed(() => [
	["Dynamic Link", "link_doctype", "=", "Customer"],
	["Dynamic Link", "link_name", "=", customer.value],
])
const choice = (active) => (active ? "border-accent bg-surface-blue-1 font-semibold text-ink-blue-3" : "border-outline-gray-2 text-ink-gray-6")

async function create() {
	if (!canSubmit.value) return
	isBusy.value = true
	try {
		await createExchangePackingSlip(props.name, customer.value, address.value, priceSource.value)
		toast.success("Exchange PS Created", `Exchange packing slip created for ${customer.value}`)
		open.value = false
		emit("done")
	} catch (error) {
		toast.error("Exchange Error", error?.message || "Failed to create exchange packing slip")
	} finally {
		isBusy.value = false
	}
}

watch(open, (value) => {
	if (!value) return
	customer.value = ""
	priceSource.value = "return_cn"
})
watch(customer, () => (address.value = ""))
</script>

<template>
	<Dialog v-model:open="open" title="Create Exchange Packing Slip" icon="truck" size="form">
		<div class="grid gap-3" data-exchange-dialog>
			<LinkInput v-model="customer" label="Exchange Customer" placeholder="Select customer..." doctype="Customer" required />
			<LinkInput v-model="address" label="Delivery Address" placeholder="Select delivery address..." doctype="Address" :filters="addressFilters" :disabled="!customer" required />
			<div>
				<p class="mb-1.5 text-[13px] font-medium text-ink-gray-5">Exchange Price</p>
				<div class="grid grid-cols-2 gap-2">
					<button type="button" class="rounded-md border px-3 py-2 text-sm" :class="choice(priceSource === 'return_cn')" @click="priceSource = 'return_cn'">Return / CN price</button>
					<button type="button" class="rounded-md border px-3 py-2 text-sm" :class="choice(priceSource === 'current')" @click="priceSource = 'current'">Current price</button>
				</div>
				<p class="mt-1.5 text-xs text-ink-gray-5">
					{{ priceSource === "current" ? "Exchange items priced at the current selling rate." : "Exchange items priced at the verified return / credit-note rate." }}
				</p>
			</div>
		</div>
		<template #footer>
			<Button variant="ghost" @click="open = false">Cancel</Button>
			<Button variant="solid" :loading="isBusy" :disabled="!canSubmit" @click="create">Create Exchange PS</Button>
		</template>
	</Dialog>
</template>
