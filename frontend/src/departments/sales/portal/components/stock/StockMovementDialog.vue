<script setup>
import { computed, ref, watch } from "vue"
import { getStockMovements } from "@/api/stock"
import { formatDate, formatDatetime } from "@/components/list/format"
import { fetchLinkTitle, getLinkTitle } from "@/components/ui/link-search"
import { displayAttributes } from "@/utils/item-attributes"
import { movementColumns, movementTotals, sortMovements } from "./movement"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Input from "@/components/ui/Input.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { useToastStore } from "@/stores/toast"
import { getMovementKinds, searchMovements } from "./report"

/** Fusion StockMovementDialog: the item's entries of one kind, each entry line in boxes per size. */
const props = defineProps({
	item: { type: String, default: "" },
	mode: { type: String, required: true },
	filters: { type: Object, required: true },
})
const open = defineModel("open", { type: Boolean, default: false })

const toast = useToastStore()
const kinds = computed(() => getMovementKinds(props.mode))
const kind = ref("inward")
const data = ref(null)
const isLoading = ref(false)
const search = ref("")
let generation = 0

const columns = computed(() => data.value?.columns ?? [])
const sortKey = ref("total")
const sortDirection = ref("desc")
const headers = computed(() => movementColumns(data.value, kind.value))
const displayGroups = computed(() => (data.value?.groups ?? []).map((group) => ({ ...group, warehouse: getLinkTitle("Warehouse", group.warehouse) || group.warehouse })))
const rows = computed(() => sortMovements(searchMovements(displayGroups.value, columns.value, search.value), sortKey.value, sortDirection.value))
const totals = computed(() => movementTotals(rows.value, headers.value))
function toggleSort(key) {
	sortDirection.value = key === sortKey.value && sortDirection.value === "asc" ? "desc" : "asc"
	sortKey.value = key
}

function formatCell(group, fieldname) {
	if (fieldname.startsWith("attribute:")) return displayAttributes(group.attributes)[fieldname.slice(10)] || "—"
	if (fieldname.startsWith("qty:")) return Number(group.qty?.[fieldname.slice(4)] || 0) || "—"
	if (fieldname === "multiplier") return group.multiplier || 1
	if (fieldname === "total") return Number(group.total || 0)
	if (fieldname === "warehouse") return getLinkTitle("Warehouse", group.warehouse) || group.warehouse || "—"
	const value = group[fieldname]
	if (fieldname === "created_at") return formatDatetime(value) || "-"
	if (fieldname === "posting_date") return formatDate(value) || "-"
	return value || "—"
}

async function load() {
	const current = ++generation
	data.value = null
	isLoading.value = true
	try {
		const result = await getStockMovements(props.item, props.filters, kind.value)
		if (current === generation) {
			data.value = result
			await Promise.all([...new Set(result.groups.map((group) => group.warehouse).filter(Boolean))].map((warehouse) => fetchLinkTitle("Warehouse", warehouse)))
		}
	} catch (error) {
		if (current === generation) toast.error("Stock movement failed", error?.message || "Unable to load stock movement details.")
	} finally {
		if (current === generation) isLoading.value = false
	}
}

function choose(key) {
	kind.value = key
	sortKey.value = "total"
	sortDirection.value = "desc"
	search.value = ""
	load()
}

watch(
	() => [open.value, props.item, props.mode],
	([isOpen]) => {
		if (isOpen && props.item) choose(kinds.value[0].key)
		else generation += 1
	},
	{ immediate: true },
)
</script>

<template>
	<Dialog v-model:open="open" :title="item || 'Stock Movement'" size="document">
		<div class="flex flex-wrap items-center gap-2 pb-3">
			<div v-if="kinds.length > 1" class="flex gap-2" role="tablist">
				<Button v-for="option in kinds" :key="option.key" :variant="kind === option.key ? 'solid' : 'outline'" :aria-selected="kind === option.key" role="tab" @click="choose(option.key)">
					{{ option.label }}
				</Button>
			</div>
			<Input v-model="search" type="search" class="ml-auto max-w-sm" placeholder="Search movements" aria-label="Search movements" />
		</div>
		<div v-if="isLoading" class="flex items-center justify-center gap-2 p-8 text-sm text-ink-gray-6" role="status"><Spinner /> Loading stock movement…</div>
		<div v-else-if="rows.length" class="max-h-[62vh] overflow-auto" data-stock-movements>
			<table class="w-full min-w-max text-xs">
				<thead class="sticky top-0 bg-surface-gray-1"><tr>
					<th v-for="column in headers" :key="column.key" class="p-2 text-left" :aria-sort="sortKey === column.key ? (sortDirection === 'asc' ? 'ascending' : 'descending') : 'none'">
						<button type="button" class="min-h-8 w-full text-left focus-visible:outline-2 focus-visible:outline-accent" :class="column.numeric && 'text-right'" :data-sort-key="column.key" @click="toggleSort(column.key)">{{ column.label }} <span v-if="sortKey === column.key" aria-hidden="true">{{ sortDirection === 'asc' ? '↑' : '↓' }}</span></button>
					</th>
				</tr></thead>
				<tbody><tr v-for="group in rows" :key="group.key" class="border-t border-outline-gray-1">
					<td v-for="column in headers" :key="column.key" class="p-2" :class="column.numeric && 'text-right tabular-nums'">{{ formatCell(group, column.key) }}</td>
				</tr></tbody>
				<tfoot class="sticky bottom-0 bg-surface-gray-1 font-semibold" data-movement-totals><tr class="border-t border-outline-gray-2">
					<td v-for="column in headers" :key="column.key" class="p-2" :class="column.numeric && 'text-right tabular-nums'">{{ totals[column.key] }}</td>
				</tr></tfoot>
			</table>
		</div>
		<p v-else class="p-8 text-center text-sm text-ink-gray-5">No stock movement found.</p>
		<template #footer><Button variant="outline" @click="open = false">Close</Button></template>
	</Dialog>
</template>
