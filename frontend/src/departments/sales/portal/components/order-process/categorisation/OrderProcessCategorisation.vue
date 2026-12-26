<script setup>
import { computed, reactive, ref } from "vue"
import CustomerName from "@/components/customer/CustomerName.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Input from "@/components/ui/Input.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useToastStore } from "@/stores/toast"
import { makePendingOrderCategorisation } from "../api"
import OrderProcessItemsTable from "../OrderProcessItemsTable.vue"
import { groupItemsByCustomer, itemKey } from "../process"
import { REASONS, getCategorisationWarning, isGroupSelected, setGroupSelection, toCategorisationLines } from "./categorisation"

/** Fusion OrderProcessCategorization: aged pending lines need a reason before packing starts. */
const props = defineProps({
	items: { type: Array, default: () => [] },
	sizeTypes: { type: Object, default: () => ({}) },
})
const emit = defineEmits(["complete"])

const toast = useToastStore()
const groups = computed(() => groupItemsByCustomer(props.items))
const selectedKeys = ref([])
const isDialogOpen = ref(false)
const isSubmitting = ref(false)
const form = reactive({ reason: "", scheduledDate: "", comments: "" })
const selectedItems = computed(() => {
	const keys = new Set(selectedKeys.value)
	return props.items.filter((item) => keys.has(itemKey(item)))
})

function openDialog() {
	if (!selectedItems.value.length) {
		toast.warn("Select items", "Select at least one pending item to categorise.")
		return
	}
	Object.assign(form, { reason: "", scheduledDate: "", comments: "" })
	isDialogOpen.value = true
}

async function submit() {
	const warning = getCategorisationWarning(form)
	if (warning) {
		toast.warn(...warning)
		return
	}
	isSubmitting.value = true
	try {
		await makePendingOrderCategorisation({ lines: toCategorisationLines(selectedItems.value), ...form })
		toast.success("Pending order categorisation completed")
		isDialogOpen.value = false
		emit("complete")
	} catch (error) {
		toast.error("Categorisation failed", error?.message || "Unable to categorise the selected items.")
	} finally {
		isSubmitting.value = false
	}
}
</script>

<template>
	<section class="relative flex min-h-0 flex-1 flex-col" data-order-categorisation>
		<div v-if="isSubmitting" class="fixed inset-0 z-[2000] grid place-items-center bg-surface-white/70 backdrop-blur-[2px]" role="status" aria-live="assertive">
			<div class="grid justify-items-center gap-3 rounded-lg border border-outline-gray-2 bg-surface-cards px-6 py-5 shadow-lg">
				<Spinner :size="28" class="text-accent" />
				<p class="text-base font-semibold text-ink-gray-9">Saving categorisation…</p>
			</div>
		</div>
		<header class="flex flex-wrap items-center justify-between gap-2 border-b border-outline-gray-1 bg-surface-cards px-4 py-3">
			<div>
				<h1 class="text-base font-semibold text-ink-gray-9">Pending Order Categorisation</h1>
				<p class="text-[11px] text-ink-gray-5">{{ selectedItems.length }} of {{ items.length }} item rows selected</p>
			</div>
			<Button variant="solid" @click="openDialog">Categorise Items</Button>
		</header>

		<div class="min-h-0 flex-1 overflow-y-auto p-3 sm:p-4">
			<div class="mx-auto grid max-w-7xl gap-3">
				<section v-for="group in groups" :key="group.customer" class="rounded-md border border-outline-gray-2 bg-surface-cards" data-categorisation-group>
					<div class="flex flex-wrap items-start gap-3 border-b border-outline-gray-1 px-3 py-2.5">
						<input
							type="checkbox"
							class="mt-1 size-4 accent-[var(--color-accent)]"
							:checked="isGroupSelected(selectedKeys, group)"
							:aria-label="`Select every line of ${group.customerName}`"
							@change="selectedKeys = setGroupSelection(selectedKeys, group, $event.target.checked)"
						/>
						<div class="min-w-0">
							<CustomerName :customer="group.customer" :label="group.customerName" />
							<p class="text-xs text-ink-gray-5">{{ group.salesPartner || "-" }} · {{ group.city || "-" }}</p>
						</div>
					</div>
					<div class="p-3">
						<OrderProcessItemsTable v-model:selected-keys="selectedKeys" :items="group.items" :size-types="sizeTypes" selectable show-order-context />
					</div>
				</section>
			</div>
		</div>

		<Dialog v-model:open="isDialogOpen" title="Order Categorisation" size="form">
			<div class="grid gap-3">
				<Select v-model="form.reason" label="Reason" placeholder="Select reason" :options="REASONS" />
				<Input v-if="form.reason === 'Scheduled'" v-model="form.scheduledDate" type="date" label="Scheduled Date" />
				<Textarea v-model="form.comments" label="Comments" :rows="4" />
			</div>
			<template #footer>
				<Button variant="outline" @click="isDialogOpen = false">Cancel</Button>
				<Button variant="solid" :loading="isSubmitting" @click="submit">Submit</Button>
			</template>
		</Dialog>
	</section>
</template>
