<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, reactive, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import IconButton from "@/components/common/IconButton.vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import { invalidateCustomerData } from "@/components/customer/live"
import { useMediaQuery } from "@/composables/useMediaQuery"
import { useDoctypeUpdates } from "@/realtime/useDoctypeUpdates"
import { isListRoute } from "@/config/workspaces/tabs"
import { canAccessItem } from "@/permissions"
import { useToastStore } from "@/stores/toast"
import AppliedFilters from "./AppliedFilters.vue"
import FilterBar from "./FilterBar.vue"
import { useColumnOrder } from "./column-order"
import ListFilters from "./ListFilters.vue"
import ListMessage from "./ListMessage.vue"
import ListPaginator from "./ListPaginator.vue"
import ListTable from "./ListTable.vue"
import ListTabs from "./ListTabs.vue"
import { filterReportRows, filterRows, getCardModel, getTabColumns, getTotalCells } from "./format"
import { matchesFuzzy } from "./fuzzy"
import { getServerArgs, isUnpaged, parseListQuery, toListQuery } from "./query"
import { createServerListResource } from "./server-resource"
import { markSalesPortalReady } from "../../../portalReadiness.js"

const BackgroundListExport = defineAsyncComponent(() => import("./BackgroundListExport.vue").then((m) => m.default))
const ListCards = defineAsyncComponent(() => import("./ListCards.vue").then((m) => m.default))

const TEXT_FILTER_DELAY = 300
const EXPORT_ICONS = { xlsx: "fileSpreadsheet", pdf: "fileText" }
const SKELETON_ROWS = 8

/** A config-driven document list. `embedded` sits inside a workspace tab, optionally pinned to `fixedTab`. */
const props = defineProps({
	config: { type: Object, required: true },
	embedded: Boolean,
	fixedTab: { type: String, default: "" },
	tabKey: { type: String, default: "tab" },
})
const canExport = computed(() => Boolean(props.config.export) && canAccessItem({ access: props.config.export.access }))
const emit = defineEmits(["open", "counts", "selection"])

const route = useRoute()
const router = useRouter()
const isDesktop = useMediaQuery("(min-width: 768px)")
const resource = createServerListResource(props.config)
const { state } = resource
const pendingFilters = reactive({})
const search = ref("")
const localSort = ref(null)
const page = ref(1)
let textFilterTimer = null
let searchTimer = null

const queryOptions = computed(() => ({ tabKey: props.tabKey, fixedTab: props.fixedTab }))
const localQuery = ref(props.config.localState ? parseListQuery(props.config, {}, queryOptions.value) : null)
const query = computed(() => localQuery.value ?? parseListQuery(props.config, route.query, queryOptions.value))
const filters = computed(() => props.config.filters.filter(canAccessItem))
const filterValues = computed(() => ({ ...query.value.filters, ...pendingFilters }))
const allowedColumns = computed(() => props.config.columns.filter(canAccessItem))
const columns = computed(() => getTabColumns(allowedColumns.value, query.value.tab))
const columnOrder = useColumnOrder(`list:${props.config.key}`, columns)
/** Lists can opt into server search; other lists keep Fusion's fuzzy search over the loaded rows, over every
 * value of the row with `searchAllValues`. */
const rows = computed(() => {
	if (props.config.serverSearch) return state.rows
	if (props.config.searchRows) return props.config.searchRows(state.rows, search.value, (page.value - 1) * query.value.pageLength)
	if (props.config.searchMode === "report") return filterReportRows(state.rows, search.value)
	if (props.config.searchFields) {
		const term = search.value.trim().toLowerCase()
		return state.rows.filter((row) => props.config.searchFields.some((field) => String(row[field] || "").toLowerCase().includes(term)))
	}
	if (props.config.searchAllValues) return state.rows.filter((row) => matchesFuzzy(Object.values(row), search.value))
	return filterRows(state.rows, columns.value, search.value)
})
const tableSort = computed(() => props.config.sortIndicatorOnly ? localSort.value ?? {} : query.value.sort)
/** Fusion list totals row (e.g. EYP Return Goods Boxes, Pieces, Cartons) over the shown rows; `footerCount` names
 * the column that reads `shown of total`, as Fusion's packing slip footer. */
const footer = computed(() => {
	if (!props.config.totals) return null
	const cells = getTotalCells(props.config.totals, columns.value, props.config.totalsLoadedRows ? state.rows : rows.value)
	if (props.config.footerCount) cells[props.config.footerCount] = `${props.config.footerLoadedCount ? state.rows.length : rows.value.length} of ${state.total ?? rows.value.length}${state.isApproximate ? "+" : ""}`
	return cells
})
const card = computed(() => props.config.card && getCardModel(props.config.card, allowedColumns.value, columns.value))
const rowKey = computed(() => props.config.rowKey ?? "name")
const isClickable = computed(() => Boolean(props.config.rowRoute))
const isEmpty = computed(() => state.hasLoaded && !state.isLoading && !state.error && !rows.value.length)
const emptyText = computed(() => props.config.emptyText ?? `No ${props.config.label.toLowerCase()} found`)
const skeletonRows = computed(() => (state.isLoading && !state.rows.length ? SKELETON_ROWS : 0))
const showTabs = computed(() => !props.fixedTab && props.config.tabs.length > 1)
const isSelectable = computed(() => Boolean(props.config.selectable?.(query.value.tab)))
const selectedKeys = ref([])
const searchPlaceholder = computed(() => props.config.searchPlaceholder ?? "Search")
/** Fusion list exports: XLSX, plus PDF where Fusion had it. */
const exportFormats = computed(() => props.config.export?.formats ?? ["xlsx"])
const exporting = ref("")
const exportableRows = computed(() => props.config.export?.searched ? rows.value : state.rows)
const backgroundExportFilters = computed(() => {
	const args = getServerArgs(props.config, query.value, { search: search.value })
	return { tab: query.value.tab, list_filters: JSON.stringify(args.filters), order_by: args.order_by, search: args.search || "" }
})
const inHeader = computed(() => props.embedded && Boolean(props.config.headerActions))
/** Where the Filters / export / Reload group renders: the workspace header, or in place. */
const actionsTarget = computed(() => (inHeader.value ? "[data-workspace-header-slot]" : null))
const showTable = computed(() => isDesktop.value || (isSelectable.value && (!props.config.mobileFields || props.config.mobileSelectionTable)) || Boolean(props.config.tableOnMobile))
/** Hidden on an empty first page; a later page left empty (its last row moved away) keeps it to go back. */
const showPaginator = computed(() => state.hasLoaded && (state.rows.length > 0 || page.value > 1) && !isUnpaged(props.config, query.value.tab))

function loadList({ recount = false } = {}) {
	if (!isListRoute(route, props.config.key)) return
	return resource.load(query.value, { page: page.value, recount: recount || Boolean(props.config.localState), search: search.value })
}

/** A `live` list re-reads its page when anyone changes a document of its DocType. */
if (props.config.live) useDoctypeUpdates(props.config.doctype, () => loadList({ recount: true }))

/** A new query starts on page 1; changing the page reloads through the `page` watcher. */
function loadFirstPage() {
	clearTimeout(searchTimer)
	selectedKeys.value = []
	if (page.value === 1) return loadList()
	page.value = 1
}

watch(() => JSON.stringify(query.value), loadFirstPage, { immediate: true })
watch(page, () => loadList())
watch(search, (value) => {
	if (!props.config.serverSearch) return
	clearTimeout(searchTimer)
	const delay = value.trim() ? (props.config.searchDebounceMs ?? TEXT_FILTER_DELAY) : 0
	searchTimer = setTimeout(loadFirstPage, delay)
})
watch(() => ({ ...state.counts }), (counts) => emit("counts", counts), { deep: true })
function scheduleSalesPortalReady() {
	if (typeof globalThis.requestAnimationFrame === "function") {
		globalThis.requestAnimationFrame(() => setTimeout(markSalesPortalReady, 0))
	} else {
		markSalesPortalReady()
	}
}

watch(
	() => state.hasLoaded || Boolean(state.error),
	(ready) => { if (ready) scheduleSalesPortalReady() },
	{ immediate: true },
)
/** Order lists retain selection on refresh; applying a query still clears it. */
watch(
	() => [state.isLoading, isSelectable.value],
	([loading, selectable]) => {
		if ((loading && !props.config.preserveSelectionOnReload) || !selectable) selectedKeys.value = []
	},
)
watch([selectedKeys, () => state.rows], ([keys]) => {
	const chosen = new Set(keys)
	emit("selection", state.rows.filter((row) => chosen.has(String(row[rowKey.value]))))
})

function toggleRow(row) {
	const key = String(row[rowKey.value])
	selectedKeys.value = selectedKeys.value.includes(key) ? selectedKeys.value.filter((item) => item !== key) : [...selectedKeys.value, key]
}

function toggleAll() {
	const keys = rows.value.map((row) => String(row[rowKey.value]))
	selectedKeys.value = keys.every((key) => selectedKeys.value.includes(key)) ? [] : keys
}

onBeforeUnmount(() => {
	clearTimeout(textFilterTimer)
	clearTimeout(searchTimer)
	resource.abort()
})

function update(patch) {
	if (localQuery.value) {
		localQuery.value = { ...query.value, ...patch }
		return
	}
	const kept = props.embedded && route.query.tab ? { tab: route.query.tab } : {}
	return router.replace({ query: { ...kept, ...toListQuery(props.config, { ...query.value, ...patch }, queryOptions.value) } })
}

async function replaceFilters(values) {
	clearTimeout(textFilterTimer)
	selectedKeys.value = []
	const applied = { ...pendingFilters }
	await update({ filters: values })
	for (const [key, value] of Object.entries(applied)) {
		if (pendingFilters[key] === value) delete pendingFilters[key]
	}
}

function changeFilter(fieldname, value) {
	const filter = props.config.filters.find((item) => item.fieldname === fieldname)
	pendingFilters[fieldname] = value
	clearTimeout(textFilterTimer)
	const delay = filter.type === "data" ? TEXT_FILTER_DELAY : 0
	textFilterTimer = setTimeout(() => replaceFilters({ ...filterValues.value }), delay)
}

function removeFilter(fieldname) {
	const values = { ...filterValues.value }
	delete values[fieldname]
	replaceFilters(values)
}

function clearAll() {
	search.value = ""
	replaceFilters({})
}

function getRowNumbers(items) {
	if (!props.config.preserveIndex && !props.config.pageRowNumbers) return undefined
	const offset = (page.value - 1) * query.value.pageLength
	return items.map((row, index) => offset + (props.config.preserveIndex ? state.rows.indexOf(row) : index) + 1)
}

function toggleSort(fieldname) {
	if (props.config.sortIndicatorOnly) {
		const sort = localSort.value
		localSort.value = { fieldname, order: sort?.fieldname === fieldname && sort.order === "asc" ? "desc" : "asc" }
		return
	}
	const { sort } = query.value
	const order = sort.fieldname === fieldname && sort.order === "desc" ? "asc" : "desc"
	update({ sort: { fieldname, order } })
}

/** `config.prefetch(row)` starts what the detail dialog needs from the row, before the dialog loads its document. */
function open(row) {
	emit("open", row)
	props.config.prefetch?.(row)
	if (!props.config.rowRoute) return
	const target = props.config.rowRoute(row)
	router.push({ ...target, query: { ...route.query, ...target.query } })
}

/** Fusion exported the loaded rows, or the searched rows where its list did (`export.searched`); a list with
 * `export.download` has the server build the file. */
async function exportRows(fileFormat) {
	const date = new Date().toISOString().slice(0, 10)
	const exportConfig = props.config.export
	exporting.value = fileFormat
	try {
		/** `export.download(args)`: the server builds the file from the list's own filters and sort (e.g. the asset
		 * register beyond the loaded page). */
		if (exportConfig.download) {
			const { filters, order_by, search: serverSearch } = getServerArgs(props.config, query.value, { search: search.value })
			await exportConfig.download({ filters, order_by, fileFormat, ...(serverSearch ? { search: serverSearch } : {}) })
			return
		}
		const exportedRows = exportableRows.value
		const { downloadTable } = await import("@/utils/export")
		await downloadTable({
			sheetTitle: exportConfig.sheetTitle,
			rowNumbers: getRowNumbers(exportedRows),
			title: exportConfig.title?.(query.value.tab, date) ?? `${props.config.label}_${date}`,
			fileFormat,
			columns: (fileFormat === "pdf" && exportConfig.pdfColumns) || exportConfig.columns || columns.value,
			...(fileFormat === "pdf" && exportConfig.details ? { details: exportConfig.details(query.value.filters, page.value) } : {}),
			rows: exportedRows,
		})
	} catch (error) {
		useToastStore().error("Export Failed", error?.message || "Could not export the list")
	} finally {
		exporting.value = ""
	}
}

function reload() {
	invalidateCustomerData()
	if (props.config.localState && page.value !== 1) {
		page.value = 1
		return
	}
	return loadList({ recount: true })
}

defineExpose({
	reload,
	clearSelection: () => (selectedKeys.value = []),
	setSelection: (keys) => (selectedKeys.value = keys),
	isApproximate: computed(() => Boolean(state.isApproximate)),
	loadExactCount: () => resource.loadExactCount(),
})
</script>

<template>
	<section class="flex h-full min-h-0 flex-col gap-3">
		<header class="flex flex-col gap-3">
			<div v-if="!embedded" class="flex min-h-15 items-center justify-between gap-3 border-b border-outline-gray-1 bg-surface-cards px-4 py-2.5">
				<div class="flex min-w-0 items-center gap-2.5">
					<span v-if="config.icon" class="grid size-8 shrink-0 place-items-center rounded-md border border-outline-gray-1 bg-surface-gray-1 text-accent" aria-hidden="true">
						<Icon :name="config.icon" :size="18" />
					</span>
					<div class="flex min-w-0 flex-col">
						<h1 class="truncate text-lg leading-[1.4] font-semibold tracking-[-0.015em] text-ink-gray-9">{{ config.label }}</h1>
						<p v-if="config.description" class="truncate text-xs text-ink-gray-5">{{ config.description }}</p>
					</div>
				</div>
				<template v-if="canExport">
					<IconButton
						v-for="format in exportFormats"
						:key="format"
						:icon="EXPORT_ICONS[format]"
						:label="config.export.label ?? format.toUpperCase()"
						:disabled="!exportableRows.length || Boolean(exporting)"
						:loading="exporting === format"
						:data-export-format="format"
						@click="exportRows(format)"
					/>
					<BackgroundListExport v-if="config.export.backgroundReport" :report="config.export.backgroundReport" :filters="backgroundExportFilters" :formats="exportFormats" />
				</template>
			</div>
			<ListTabs
				v-if="showTabs"
				:class="!embedded && '-mt-3 bg-surface-cards px-3'"
				:model-value="query.tab"
				:tabs="config.tabs"
				:counts="state.counts"
				:is-approximate="state.isApproximate"
				@update:model-value="update({ tab: $event })"
				@load-exact-count="resource.loadExactCount()"
			/>
		</header>

		<div class="flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-outline-card bg-surface-cards" data-list-card>
			<div class="flex min-w-0 flex-wrap items-center gap-2 px-3 py-2.5">
				<div class="relative w-full" :class="config.filterBar ? 'sm:min-w-48 sm:flex-[1.5]' : 'sm:w-[min(538px,45%)]'">
					<Input v-model="search" type="search" icon="search" dense :placeholder="searchPlaceholder" :aria-label="searchPlaceholder" />
				</div>
				<FilterBar
					v-if="config.filterBar"
					:filters="filters"
					:values="query.filters"
					:search="search"
					:loading="state.isLoading"
					@replace="replaceFilters"
					@clear="clearAll"
				/>
				<ListFilters
					v-else-if="!config.filterDrawer && filters.length"
					class="min-w-0 flex-1"
					:filters="filters"
					:values="filterValues"
					@change="changeFilter"
					@replace="replaceFilters"
				/>
				<!-- `headerActions` lists (Fusion Items) show Filters and an icon Refresh in the workspace header. -->
				<Teleport defer :to="actionsTarget ?? 'body'" :disabled="!actionsTarget">
					<div class="flex shrink-0 flex-wrap items-center gap-2 sm:ml-auto">
						<template v-if="embedded && canExport">
							<IconButton
								v-for="format in exportFormats"
								:key="format"
								:icon="EXPORT_ICONS[format]"
								:label="config.export.label ?? format.toUpperCase()"
								:disabled="!exportableRows.length || Boolean(exporting)"
								:loading="exporting === format"
								:data-export-format="format"
								@click="exportRows(format)"
							/>
							<BackgroundListExport v-if="config.export.backgroundReport" :report="config.export.backgroundReport" :filters="backgroundExportFilters" :formats="exportFormats" />
						</template>
						<ListFilters
							v-if="config.filterDrawer"
							:filters="filters"
							:values="filterValues"
							drawer
							:clear-applies="config.clearFiltersApplies !== false"
							:title="config.filterTitle"
							@change="changeFilter"
							@replace="replaceFilters"
						/>
						<Button v-if="columnOrder.isCustomized.value" variant="ghost" title="Reset column order" data-reset-columns @click="columnOrder.reset()">
							<Icon name="rotateCcw" :size="14" />
							Reset columns
						</Button>
						<IconButton v-if="embedded && config.refresh" icon="refresh" label="Reload" :loading="state.isLoading" @click="reload" />
					</div>
				</Teleport>
			</div>
			<AppliedFilters v-if="config.filterDrawer" class="px-2.5 pb-2.5" :filters="filters" :values="query.filters" @remove="removeFilter" @clear="clearAll" />

			<div
				class="min-h-0 flex-1 overflow-auto border-t border-outline-gray-2 transition-opacity"
				:class="state.isLoading && state.rows.length && 'opacity-60'"
				:aria-busy="state.isLoading"
			>
				<ListMessage
					v-if="state.error && !(config.keepRowsOnError && state.rows.length)"
					tone="error"
					:title="`Could not load ${config.label.toLowerCase()}`"
					:message="state.error.message"
					action-label="Retry"
					@action="reload"
				/>
				<ListTable
					v-else-if="showTable"
					:columns="columnOrder.columns.value"
					:rows="rows"
					:row-key="rowKey"
					:sort="tableSort"
					:row-numbers="getRowNumbers(rows)"
					:skeleton-rows="skeletonRows"
					:clickable="isClickable"
					:selectable="isSelectable"
					:selected="selectedKeys"
					:row-accent="config.rowAccent"
					:footer="footer"
					:empty-text="isEmpty ? emptyText : ''"
					@sort="toggleSort"
					@open="open"
					@toggle="toggleRow"
					@toggle-all="toggleAll"
					@reorder="columnOrder.move"
				/>
				<ListCards
					v-else-if="!isEmpty"
					:fields="config.mobileFields"
					:columns="columns"
					:rows="rows"
					:row-key="rowKey"
					:skeleton-rows="skeletonRows"
					:card="card"
					:clickable="isClickable"
					@open="open"
				/>
				<p v-else-if="isEmpty" class="grid min-h-40 place-items-center p-4 text-center text-base text-ink-gray-5" data-list-empty>{{ emptyText }}</p>
			</div>

			<ListPaginator
				v-if="showPaginator"
				v-model:page="page"
				:page-length="query.pageLength"
				:shown="state.rows.length"
				:total="state.total"
				:is-approximate="state.isApproximate"
				:is-counting="state.isCounting"
				:disabled="state.isLoading"
				:count-bounded="config.paginationCountBounded"
				@load-exact-count="resource.loadExactCount()"
			/>
		</div>
	</section>
</template>
