<script setup>
import { computed, onMounted, ref, watch } from "vue"
import { useRoute } from "vue-router"
import { getStockReport, getStockWarehouses } from "@/api/stock"
import { usePanelState } from "@/composables/usePanelState"
import { downloadList } from "@/api/reports"
import { balanceExport } from "./balance-export"
import { downloadTable } from "@/utils/export"
import { getFilterDefault } from "@/components/list/filters"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import ListFilters from "@/components/list/ListFilters.vue"
import IconButton from "@/components/common/IconButton.vue"
import Input from "@/components/ui/Input.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { useBootStore } from "@/stores/boot"
import { useToastStore } from "@/stores/toast"
import StockMovementDialog from "./StockMovementDialog.vue"
import { REPORT_TITLES, getExportTable, getReportFilters, getVisibleGroups, toServerFilters } from "./report"

/** Fusion StockReportTab: Item Stock, Datewise Inward or Datewise Outward as an item x size grid. */
const route = useRoute()
const toast = useToastStore()
const boot = useBootStore()
const panel = usePanelState("stock-item")
const mode = computed(() => ({ inward: "inward", outward: "outward" })[route.query.tab] || "stock")
const title = computed(() => REPORT_TITLES[mode.value])
const warehouses = ref([])
const values = ref({})
const data = ref(null)
const isLoading = ref(false)
const search = ref("")

const columns = computed(() => [...new Set((data.value?.grid.groups ?? []).flatMap((group) => Object.keys(group.categories ?? {})))])
const filters = computed(() => getReportFilters(mode.value, warehouses.value, columns.value, boot.isInternal))
const groups = computed(() => getVisibleGroups(data.value?.grid.groups ?? [], mode.value, values.value, search.value))
const grid = computed(() => ({ ...(data.value?.grid ?? { size_types: {} }), groups: groups.value }))
const serverFilters = computed(() => toServerFilters(values.value))
const extraColumns = computed(() => (mode.value === "stock" ? values.value.item_columns ?? [] : []).map((label) => ({ key: label, label })))

function getDefaults() {
	return Object.fromEntries(filters.value.map((filter) => [filter.fieldname, getFilterDefault(filter)]).filter(([, value]) => value !== undefined))
}

async function load() {
	isLoading.value = true
	try {
		data.value = await getStockReport(mode.value, serverFilters.value)
	} catch (error) {
		data.value = null
		toast.error(`${title.value} failed`, error?.message || "Unable to load the stock report.")
	} finally {
		isLoading.value = false
	}
}

function applyFilters(next) {
	values.value = next
	load()
}

function exportRows() {
	if (mode.value === "stock") return downloadList({ title: title.value, fileFormat: "xlsx", ...balanceExport(groups.value, grid.value.size_types, extraColumns.value.map((column) => column.label)) })
	const table = getExportTable(groups.value, extraColumns.value.map((column) => column.label))
	return downloadTable({ title: title.value, fileFormat: "xlsx", ...table })
}

/** Read configured warehouses once when this screen opens. */
async function loadWarehouses() {
	if (warehouses.value.length) return
	try {
		warehouses.value = await getStockWarehouses()
	} catch (error) {
		toast.error("Warehouses failed", error?.message || "Unable to load the warehouses.")
	}
}

async function openMode() {
	await loadWarehouses()
	applyFilters(getDefaults())
}

onMounted(() => watch(mode, openMode, { immediate: true }))
</script>

<template>
	<section class="relative flex min-h-0 flex-col overflow-auto rounded-lg border border-outline-gray-2 bg-surface-cards" data-stock-report>
		<div v-if="isLoading" class="absolute inset-0 z-10 flex items-center justify-center gap-2 bg-surface-cards/70 text-sm text-ink-gray-6" role="status">
			<Spinner /> Loading stock report…
		</div>
		<div class="flex flex-wrap items-center gap-2 border-b border-outline-gray-1 p-3">
			<h2 class="text-base font-semibold text-ink-gray-9">{{ title }}</h2>
			<div class="ml-auto flex items-center gap-2">
				<IconButton icon="refresh" label="Refresh" :loading="isLoading" @click="load" />
				<ListFilters :filters="filters" :values="values" drawer :title="`${title} Filters`" @replace="applyFilters" />
				<IconButton v-if="groups.length" icon="download" label="XLSX" @click="exportRows" />
			</div>
		</div>
		<div class="border-b border-outline-gray-1 px-3 py-2">
			<Input v-model="search" type="search" class="max-w-sm" placeholder="Search loaded items" aria-label="Search loaded items" />
		</div>
		<div class="min-h-0 p-3">
			<ItemSizeGrid v-if="groups.length" :grid="grid" :document-scroll="false" :show-zero="mode === 'stock'" :header-types="mode === 'stock' ? null : Object.keys(grid.size_types)" :extra-columns="extraColumns" clickable column-totals quantity-label="Total Boxes" @row-click="panel.show($event.product || $event.item_code)">
				<template #extra="{ group, column }">{{ group.categories?.[column.key] ?? "" }}</template>
			</ItemSizeGrid>
			<p v-else-if="!isLoading" class="p-8 text-center text-sm text-ink-gray-5">No stock items found.</p>
		</div>
		<StockMovementDialog v-model:open="panel.open.value" :item="panel.name.value" :mode="mode" :filters="serverFilters" />
	</section>
</template>
