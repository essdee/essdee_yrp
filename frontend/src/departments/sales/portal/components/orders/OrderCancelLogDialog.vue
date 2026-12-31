<script setup>
import { ref, watch } from "vue"
import { getOrderCancelLogs } from "@/api/orders"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import { useToastStore } from "@/stores/toast"
import ItemSizeGridSection from "../detail/grid/ItemSizeGridSection.vue"
import { orderSection } from "../detail/orders/order"

/** Fusion OrderCancelLogDialog: each approved cancellation with its cancelled and pending-at-request items. */
const props = defineProps({ order: { type: String, required: true } })
const open = defineModel("open", { type: Boolean, default: false })

const toast = useToastStore()
const isLoading = ref(false)
const logs = ref([])
const ratioColumns = [{ key: "multiplier", label: "Mult." }]
const FIELDS = [
	["Cancel Log", "cancel_log"],
	["Reason", "reason"],
	["User", "user"],
	["Remarks", "remarks"],
]

async function load() {
	isLoading.value = true
	try {
		logs.value = (await getOrderCancelLogs(props.order)) || []
	} catch (error) {
		logs.value = []
		toast.error("Cancel Log Failed", error?.message || "Could not load order cancel logs")
	} finally {
		isLoading.value = false
	}
}

watch(open, (value) => value && load(), { immediate: true })
</script>

<template>
	<Dialog v-model:open="open" :title="`Cancel Log — ${order}`" size="xl">
		<div v-if="isLoading" class="grid min-h-40 place-items-center text-sm text-ink-gray-5" aria-busy="true">Loading cancel logs…</div>
		<div v-else-if="logs.length" class="flex flex-col gap-3">
			<article v-for="log in logs" :key="log.cancel_log" class="rounded-lg border border-outline-gray-2 bg-surface-cards p-3" data-cancel-log>
				<dl class="grid gap-2 text-xs sm:grid-cols-2 lg:grid-cols-4">
					<div v-for="[label, field] in FIELDS" :key="field">
						<dt class="text-ink-gray-5">{{ label }}</dt>
						<dd class="font-medium text-ink-gray-8">{{ log[field] || "—" }}</dd>
					</div>
				</dl>
				<ItemSizeGridSection class="mt-3" title="Updated Order Items" :grid="orderSection(log.grid, 'original')" :trailing-columns="ratioColumns" collapsible open compact>
					<template #totals />
				</ItemSizeGridSection>
				<ItemSizeGridSection class="mt-2" title="Original Order Items" :grid="orderSection(log.grid, 'pending')" :trailing-columns="ratioColumns" collapsible compact>
					<template #totals />
				</ItemSizeGridSection>
			</article>
		</div>
		<p v-else class="grid min-h-40 place-items-center text-sm text-ink-gray-5">No cancel logs found.</p>
		<template #footer>
			<Button variant="outline" @click="open = false">Close</Button>
		</template>
	</Dialog>
</template>
