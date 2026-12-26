<script setup>
import { onMounted, ref } from "vue"
import { getChatMessage } from "@/api/agent"
import { formatNumber } from "@/components/list/format"
import Dialog from "@/components/ui/Dialog.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { useToastStore } from "@/stores/toast"
import { getStatusColor } from "./agent"

/** Fusion's ChatPointsDialog: Total Points, the status and the message's items or item groups. */
const props = defineProps({ name: { type: String, required: true } })
const open = defineModel("open", { type: Boolean, default: false })
const toast = useToastStore()
const detail = ref(null)
const isLoading = ref(true)

onMounted(async () => {
	try {
		detail.value = await getChatMessage(props.name)
	} catch (error) {
		toast.error("Point details failed", error?.message || "Unable to load point details.")
	} finally {
		isLoading.value = false
	}
})
</script>

<template>
	<Dialog v-model:open="open" title="Point Details" size="form">
		<div class="p-4" data-point-details>
			<p v-if="isLoading" class="flex items-center justify-center gap-2 py-10 text-sm text-ink-gray-5"><Spinner /> Loading point details…</p>
			<template v-else-if="detail">
				<div class="mb-4 flex items-center justify-between rounded-lg border border-outline-gray-1 p-3">
					<div>
						<p class="text-[11px] text-ink-gray-5">Total Points</p>
						<p class="text-xl font-semibold text-ink-gray-9 tabular-nums">{{ formatNumber(detail.points) }}</p>
					</div>
					<IndicatorPill :label="detail.points_status || 'Unknown'" :color="getStatusColor(detail.points_status)" />
				</div>
				<h3 class="mb-2 text-sm font-semibold text-ink-gray-9">Items / Item Groups</h3>
				<div v-for="(item, index) in detail.items" :key="index" class="mb-2 flex items-center justify-between rounded-lg border border-outline-gray-1 p-3">
					<span class="text-sm font-medium text-ink-gray-8">{{ item.item_group || item.item || "Unnamed Item" }}</span>
					<span class="text-xs text-ink-gray-5">Qty: {{ item.qty }}</span>
				</div>
				<p v-if="!detail.items.length" class="py-5 text-center text-sm text-ink-gray-5">No items found</p>
			</template>
		</div>
	</Dialog>
</template>
