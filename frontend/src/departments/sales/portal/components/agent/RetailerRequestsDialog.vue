<script setup>
import { computed, onMounted, ref } from "vue"
import { getRetailerPointRequests } from "@/api/agent"
import { getNextSort } from "@/components/report/view"
import { formatDate, formatNumber } from "@/components/list/format"
import Dialog from "@/components/ui/Dialog.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { useToastStore } from "@/stores/toast"
import { getStatusColor, sortRows } from "./agent"

/** Fusion's RetailerRequestsDialog: Retailer, Requested On, Points and Status of the row's open requests. */
const props = defineProps({ requests: { type: Array, required: true } })
const open = defineModel("open", { type: Boolean, default: false })
const toast = useToastStore()
const rows = ref([])
const isLoading = ref(true)
const sort = ref(null)
const sorted = computed(() => sortRows(rows.value, sort.value))
const COLUMNS = [
	{ fieldname: "retailer_name", label: "Retailer" },
	{ fieldname: "requested_on", label: "Requested On" },
	{ fieldname: "points", label: "Points", align: "text-right" },
	{ fieldname: "points_status", label: "Status" },
]

onMounted(async () => {
	try {
		rows.value = await getRetailerPointRequests(props.requests)
	} catch (error) {
		toast.error("Point requests failed", error?.message || "Unable to load point requests.")
	} finally {
		isLoading.value = false
	}
})
</script>

<template>
	<Dialog v-model:open="open" title="Retailer Point Requests" size="panel">
		<div class="h-[440px] overflow-auto p-3" data-point-requests>
			<p v-if="isLoading" class="flex items-center justify-center gap-2 py-10 text-sm text-ink-gray-5"><Spinner /> Loading retailer point requests…</p>
			<p v-else-if="!rows.length" class="py-10 text-center text-sm text-ink-gray-5">No point requests found</p>
			<table v-else class="w-full border-separate border-spacing-0 text-sm">
				<thead>
					<tr>
						<th v-for="column in COLUMNS" :key="column.fieldname" scope="col" class="h-8 border-b border-outline-gray-2 bg-surface-gray-2 px-3 font-normal text-ink-gray-5" :class="column.align ?? 'text-left'">
							<button type="button" class="inline-flex items-center gap-1" @click="sort = getNextSort(sort, column.fieldname)">
								{{ column.label }}<span v-if="sort?.fieldname === column.fieldname">{{ sort.order === "asc" ? "↑" : "↓" }}</span>
							</button>
						</th>
					</tr>
				</thead>
				<tbody>
					<tr v-for="row in sorted" :key="row.name">
						<td class="border-b border-outline-gray-1 px-3 py-2 text-ink-gray-8">{{ row.retailer_name }}</td>
						<td class="border-b border-outline-gray-1 px-3 py-2 text-ink-gray-8">{{ formatDate(row.requested_on) }}</td>
						<td class="border-b border-outline-gray-1 px-3 py-2 text-right text-ink-gray-8 tabular-nums">{{ formatNumber(row.points) }}</td>
						<td class="border-b border-outline-gray-1 px-3 py-2"><IndicatorPill :label="row.points_status || 'Pending'" :color="getStatusColor(row.points_status || 'Pending')" /></td>
					</tr>
				</tbody>
			</table>
		</div>
	</Dialog>
</template>
