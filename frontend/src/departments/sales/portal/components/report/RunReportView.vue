<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, reactive, ref, shallowRef, useTemplateRef, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import AppliedFilters from "@/components/list/AppliedFilters.vue"
import FilterControl from "@/components/list/FilterControl.vue"
import ListFilters from "@/components/list/ListFilters.vue"
import ListMessage from "@/components/list/ListMessage.vue"
import { isShown, normalizeFilters, parseFilters, validateFilters } from "@/components/list/filters"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import { getReportPanel } from "@/router/fusion-state"
import { canAccessItem } from "@/permissions"
import { GROUP_FIELD, KIND_FIELD } from "./engine/engine"
import { useColumnOrder } from "@/components/list/column-order"
import { createEngineClient } from "./engine/client"
import ReportExportActions from "./ReportExportActions.vue"
import ReportGeneratedAt from "./ReportGeneratedAt.vue"
import ReportStatus from "./ReportStatus.vue"
import ReportSummary from "./ReportSummary.vue"
import ReportTable from "./ReportTable.vue"
import { useReportQuery } from "./useReportQuery"
import { useReportRun } from "./useReportRun"
import { fromReportFilters } from "./prepared"
import { getActiveFilters, getCountText, getDrilldownFilters, getNextSort, getSummaryTiles, toReportFilters, toViewColumns } from "./view"

const ReportDrilldownDialog = defineAsyncComponent(() => import("./ReportDrilldownDialog.vue"))

const WORKING_DELAY_MS = 150

/**
 * A report run on the server: filters, run status, then the column filter row, sort and totals in a worker. The
 * column filters replace a global search, as the owner asked.
 * `baseFilters` fixes the run's filters (a drill-down); the screen then keeps no filters in the URL.
 * `config.manualRun` runs only on Apply or Refresh (Fusion Order Survey); `toolbar` filters sit in the toolbar
 * instead of in the drawer (a `toolbarClass` sizes one, `toolbarLabel` names it inline, `toolbarEnd` puts it after Filters; a filter's `normalize`
 * adjusts its value after a change) and re-run a loaded report at once. `config.countNoun` shows the row count. `config.runWhen(values)` keeps the
 * screen idle until it holds (Party Outstanding needs a customer); `config.showSummary` shows the result's
 * summary tiles, above the toolbar or, with "below", under it (Fusion Accounts Survey's Opening Balance);
 * `config.actions` is a toolbar component given the filter values (Ledger PDF); `config.chart` a component
 * shown above the table with the config, result and values (Agent points). `emptyText` may be a function of the
 * values (a view toggle). Without a drill-down,
 * `config.rowClick(values)` makes rows (not subtotals) clickable and emits `row-click`.
 * `config.defaultSort` (`fieldname`, `order`) is the sort a run starts with (Fusion's Total Boxes, biggest first).
 * `config.idleColumns` shows the grid's header before a run; `config.heading` titles the screen with the
 * last-fetched age; `config.rowAction` (`icon`, `label`, `run(row)`) adds a row icon button; `config.rowActions` lists
 * such actions, each with an optional `access` and a `dialog` (opened with `row`) in place of `run`: a menu when more than one is allowed;
 * `config.refreshLabel` names the Refresh icon; `config.runLabel` adds Fusion's primary run button (Show Report); `appliedFilters: false` hides the chips.
 * In a drill-down, filters are local (toolbar filters such as Fusion's "Select Customer"); a `local` filter
 * never reaches the server. `config.selection` (`key`, `preselect`, `access`, `bar`) adds row checkboxes and a header select-all when allowed (grouped reports keep their group chevrons): a row click toggles
 * `v-model:selected` (keys), `bar` shows under the table while rows are selected (`keys`, emits `clear` and `select-all`), and `loaded` gives every row and the columns once the run loads; `config.alwaysFresh` never reuses an earlier run. `config.links` maps a column
 * to a route for its value (opened over the screen, query kept). A drill-down's `dialog` replaces the
 * standard dialog and gets the clicked row's group (`context`); its `changed` re-runs this report.
 * The `lead` slot starts the toolbar's left side, followed by the applied filter chips (Pending's mode switch).
 */
const props = defineProps({
	config: { type: Object, required: true },
	baseFilters: { type: Object, default: null },
})
const emit = defineEmits(["row-click", "loaded"])
const selected = defineModel("selected", { type: Array, default: () => [] })

const engine = createEngineClient()
const { filters: queryValues, setFilters } = props.baseFilters ? useLocalFilters() : useReportQuery(props.config)
const route = useRoute()
const preparedName = computed(() => !props.baseFilters && typeof route.query.prepared_report_name === "string" ? route.query.prepared_report_name : null)
const savedFilters = ref(null)
const values = computed(() => preparedName.value && savedFilters.value ? savedFilters.value : queryValues.value)
const router = useRouter()
const routePanel = props.baseFilters ? null : getReportPanel(props.config.key)
const { state, run, reset } = useReportRun(props.config.key, loadResult)
const actions = props.config.actions && defineAsyncComponent(props.config.actions)
const chart = props.config.chart && defineAsyncComponent(props.config.chart)
const table = useTemplateRef("table")
const columnFilters = ref({})
const defaultSort = props.config.defaultSort ?? null
const sort = ref(defaultSort)
const view = reactive({ length: 0, groups: 0, totals: {}, isGrouped: true, isCollapsible: false, version: 0 })
const isAllExpanded = ref(false)
const isWorking = ref(false)
const drilldownRow = ref(null)
const isDrilldownOpen = ref(false)
const drilldownContext = ref([])
let workingTimer = null

const filters = computed(() => props.config.filters.filter(canAccessItem))
const drawerFilters = computed(() => filters.value.filter((filter) => !filter.toolbar))
const hasAppliedFilters = computed(() => Boolean(drawerFilters.value.length) && props.config.appliedFilters !== false)
const toolbarFilters = computed(() => filters.value.filter((filter) => filter.toolbar && isShown(filter, values.value)))
const startFilters = computed(() => toolbarFilters.value.filter((filter) => !filter.toolbarEnd))
const endFilters = computed(() => toolbarFilters.value.filter((filter) => filter.toolbarEnd))
const toolbarValues = computed(() => Object.fromEntries(toolbarFilters.value.map((filter) => [filter.fieldname, values.value[filter.fieldname]])))
const drawerValues = computed(() => {
	const drawerFields = new Set(drawerFilters.value.map((filter) => filter.fieldname))
	return Object.fromEntries(Object.entries(values.value).filter(([fieldname]) => drawerFields.has(fieldname)))
})
const invalid = computed(() => validateFilters(filters.value, values.value))
const getText = (text) => (typeof text === "function" ? text(values.value) : text)
const emptyText = computed(() => getText(props.config.emptyText))
const result = computed(() => state.result ?? {})
const reportColumns = computed(() => withLinks(toViewColumns(result.value.columns)))
const columnOrder = useColumnOrder(`report:${props.config.key}`, reportColumns, () => result.value.header ?? [])
const columns = columnOrder.columns
const selection = props.config.selection && canAccessItem(props.config.selection) ? props.config.selection : null
const selectionBar = selection?.bar && defineAsyncComponent(selection.bar)
const rowAction = computed(() => {
	if (!props.config.rowActions) return props.config.rowAction ?? null
	const items = props.config.rowActions.filter(canAccessItem)
	return items.length > 1 ? { icon: "more", label: "Actions", items } : items[0] ?? null
})
const actionDialogs = new Map()
const actionDialog = shallowRef(null)
const isActionDialogOpen = ref(false)
const selectedKeys = computed(() => new Set(selected.value))
const selectableCount = ref(0)
const selectionState = computed(() => {
	if (!selected.value.length) return "none"
	return selected.value.length >= selectableCount.value ? "all" : "some"
})
const canQuery = computed(() => state.status === "ready")
const rowCount = computed(() => (state.status === "ready" ? view.length : state.status === "loading" ? state.loaded : 0))
const spanFields = computed(() => result.value.spans?.row_span_columns ?? [])
const isFlattened = computed(() => spanFields.value.length > 0 && !view.isGrouped)
const isEmpty = computed(() => state.status === "ready" && view.length === 0)
const isIdle = computed(() => state.status === "idle" && Boolean(props.config.idleText))
/** Fusion grids that show their header row before a run (`config.idleColumns`, report column shape). */
const idleColumns = toViewColumns(props.config.idleColumns ?? [])
const isIdleTable = computed(() => isIdle.value && idleColumns.length > 0)
/** A manual report waits for Apply or Refresh before it reports missing filters, as Fusion's Show Report. */
const isManualIdle = computed(() => Boolean(props.config.manualRun) && state.status === "idle")
const hasRows = computed(() => ["loading", "ready"].includes(state.status) && columns.value.length > 0)
const summary = computed(() => (props.config.showSummary && (hasRows.value || canQuery.value) ? getSummaryTiles(result.value.summary, view.totals) : []))
const refreshLabel = props.config.refreshLabel ?? "Refresh"
const drilldown = computed(() => props.config.drilldown ?? null)
/** `layout: "workspace"` is Fusion's FReportWorkspace: padded, with the title-case report grid. */
const isWorkspace = props.config.layout === "workspace"
const isClickable = computed(() => Boolean(selection || drilldown.value || props.config.rowClick?.(values.value)))
const drilldownDialog = drilldown.value?.dialog ? defineAsyncComponent(drilldown.value.dialog) : ReportDrilldownDialog
const drilldownFilters = computed(() => drilldownRow.value && getDrilldownFilters(drilldown.value, drilldownRow.value, toReportFilters(filters.value, values.value)))

// Resolve saved Fusion drill-down links after the report has loaded its item metadata.
watch(
	() => [state.status, routePanel && route.query[routePanel.panelKey], routePanel && route.query[routePanel.documentKey]],
	async ([status, panel, name], _previous, onCleanup) => {
		if (!routePanel || !drilldown.value) return
		if (panel !== routePanel.panel || !name) { isDrilldownOpen.value = false; return }
		if (status !== "ready" || (isDrilldownOpen.value && drilldownRow.value?.[drilldown.value.rowFilter] === name)) return
		let cancelled = false
		onCleanup(() => { cancelled = true })
		try {
			const rows = await engine.all()
			if (cancelled) return
			const row = rows.find((row) => row[drilldown.value.rowFilter] === name || row.item_name === name) ?? { [drilldown.value.rowFilter]: name, item_name: name }
			drilldownContext.value = rows.filter((item) => item[drilldown.value.rowFilter] === row[drilldown.value.rowFilter])
			drilldownRow.value = row
			isDrilldownOpen.value = true
		} catch (error) { if (!cancelled) throw error }
	},
)
watch(isDrilldownOpen, (open) => {
	if (open || !routePanel || route.query[routePanel.panelKey] !== routePanel.panel) return
	const query = { ...route.query }
	delete query[routePanel.panelKey]
	delete query[routePanel.documentKey]
	router.replace({ query })
})

/** A drill-down keeps its own filters (defaults first), never the URL. */
function useLocalFilters() {
	const local = ref(parseFilters(props.config.filters, {}))
	return { filters: local, setFilters: async (next) => (local.value = next) }
}

function withLinks(viewColumns) {
	const links = props.config.links ?? {}
	return viewColumns.map((column) => {
		const link = links[column.fieldname]
		if (!link) return column
		return { ...column, route: (row) => ({ ...link.route(row[column.fieldname]), query: route.query }), routeLabel: (row) => link.label(row[column.fieldname]) }
	})
}

function start(options = {}) {
	if (preparedName.value && !options.force) {
		resetView()
		return run({}, { preparedReportName: preparedName.value, onFilters: (saved) => {
			savedFilters.value = fromReportFilters(props.config.filters, saved)
		} })
	}
	if (invalid.value) return
	resetView()
	if (props.config.runWhen && !props.config.runWhen({ ...props.baseFilters, ...values.value })) return reset()
	run({ ...props.baseFilters, ...toReportFilters(filters.value, values.value) }, props.config.alwaysFresh ? { ...options, force: true } : options)
}

function resetView() {
	columnFilters.value = {}
	if (!props.config.preserveSortOnRun) sort.value = defaultSort
	Object.assign(view, { length: 0, groups: 0, totals: {}, isGrouped: true })
	table.value?.scrollToTop()
}

async function loadResult(run, onProgress) {
	isAllExpanded.value = false
	await engine.load(
		{ requestId: run.request_id, chunkCount: run.chunk_count },
		(progress) => {
			onProgress(progress)
			view.version += 1
		},
	)
	await query()
	if (selection) {
		const rows = await engine.all()
		getSelectableKeys(rows)
		selected.value = selection.preselect ? rows.filter(selection.preselect).map(selection.key) : []
		emit("loaded", { rows, columns: columns.value })
	}
}

/** Re-run column filters and sort in the worker; "Working…" shows only when it takes a moment. */
async function query() {
	clearTimeout(workingTimer)
	workingTimer = setTimeout(() => (isWorking.value = true), WORKING_DELAY_MS)
	try {
		const next = await engine.query({ filters: getActiveFilters(columnFilters.value), sort: sort.value })
		if (next) Object.assign(view, next, { version: view.version + 1 })
	} finally {
		clearTimeout(workingTimer)
		isWorking.value = false
	}
}

/** Show a group change from the worker: the view and its length change, the rows are fetched again. */
async function showGroups(change) {
	const next = await change
	if (next) Object.assign(view, next, { version: view.version + 1 })
}

function expandAll(expand) {
	isAllExpanded.value = expand
	showGroups(engine.expandAll(expand))
}

watch(() => JSON.stringify([queryValues.value, preparedName.value]), () => {
	savedFilters.value = null
	if (preparedName.value) return start()
	if (!props.config.manualRun) return start()
	resetView()
	reset()
}, { immediate: true })

/** Drawer Apply keeps the toolbar values; a manual report runs now. */
async function applyFilters(next) {
	await setFilters({ ...toolbarValues.value, ...next })
	if (props.config.manualRun) start()
}

async function setToolbarFilter(fieldname, value) {
	const wasLoaded = state.status !== "idle"
	await setFilters(normalizeFilters(filters.value, { ...values.value, [fieldname]: value }))
	if (props.config.manualRun && wasLoaded) start()
}

function onSort(fieldname) {
	sort.value = getNextSort(sort.value, fieldname)
	query()
}

function onFilter(fieldname, text) {
	columnFilters.value = { ...columnFilters.value, [fieldname]: text }
	query()
}

function resetGrouping() {
	columnFilters.value = {}
	sort.value = null
	query()
}

async function openRow(row) {
	if (selection) return row[KIND_FIELD] === "subtotal" || toggle(selection.key(row))
	if (!drilldown.value) {
		if (row[KIND_FIELD] !== "subtotal") emit("row-click", row)
		return
	}
	drilldownContext.value = row[GROUP_FIELD] == null ? [row] : await engine.group(row[GROUP_FIELD])
	drilldownRow.value = row
	isDrilldownOpen.value = true
	if (routePanel) router.replace({ query: { ...route.query, [routePanel.panelKey]: routePanel.panel, [routePanel.documentKey]: row[drilldown.value.rowFilter] } })
}

function toggle(key) {
	selected.value = selectedKeys.value.has(key) ? selected.value.filter((item) => item !== key) : [...selected.value, key]
}

/** Every selectable row's key; their count tells the header checkbox when all are selected. */
function getSelectableKeys(rows) {
	const keys = [...new Set(rows.filter((row) => row[KIND_FIELD] !== "subtotal").map(selection.key))]
	selectableCount.value = keys.length
	return keys
}

async function selectAll() {
	selected.value = getSelectableKeys(await engine.all())
}

async function onSelectAll(checked) {
	if (checked) return selectAll()
	selected.value = []
}

/** A dialog action opens over the report with the row; any other runs. */
function onRowAction(row, item = rowAction.value) {
	if (!item.dialog) return item.run(row)
	if (!actionDialogs.has(item.key)) actionDialogs.set(item.key, defineAsyncComponent(item.dialog))
	actionDialog.value = { component: actionDialogs.get(item.key), row, id: (actionDialog.value?.id ?? 0) + 1 }
	isActionDialogOpen.value = true
}

function removeFilter(fieldname) {
	const next = { ...values.value }
	delete next[fieldname]
	setFilters(next)
}

defineExpose({ rerun: () => start({ force: true }) })

onBeforeUnmount(() => {
	clearTimeout(workingTimer)
	engine.terminate()
})
</script>

<template>
	<section class="relative flex h-full min-h-0 flex-col gap-2" :class="isWorkspace && 'sm:p-3'" :data-report="config.key">
		<ReportSummary v-if="summary.length && config.showSummary !== 'below'" :tiles="summary" />
		<!-- Fusion FReportWorkspace toolbar: toolbar filters on the left, actions, Refresh and Filters on the right. -->
		<div class="flex min-w-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
			<div class="flex min-w-0 flex-wrap items-center gap-2 empty:hidden sm:flex-[1_1_20rem]">
				<div v-if="$slots.lead" class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2" data-report-lead>
					<slot name="lead" />
					<AppliedFilters v-if="hasAppliedFilters" :filters="drawerFilters" :values="values" @remove="removeFilter" @clear="setFilters(toolbarValues)" />
				</div>
				<div v-if="config.heading" class="flex items-center gap-3" data-report-heading>
					<h2 class="text-lg font-semibold text-ink-gray-9">{{ config.heading }}</h2>
				</div>
				<div v-for="filter in startFilters" :key="filter.fieldname" :class="[filter.toolbarClass ?? (filter.type === 'multi-link' ? 'w-60' : 'shrink-0'), filter.toolbarLabel && 'flex items-center gap-2']" :data-toolbar-filter="filter.fieldname">
					<span v-if="filter.toolbarLabel" class="text-xs font-semibold text-ink-gray-6">{{ filter.label }}</span>
					<FilterControl :filter="filter" :values="values" :model-value="values[filter.fieldname] ?? ''" @update:model-value="setToolbarFilter(filter.fieldname, $event)" />
				</div>
				<span v-if="config.countNoun" class="text-xs text-ink-gray-5" data-report-row-count>{{ getCountText(canQuery ? view.length : 0, config.countNoun) }}</span>
			</div>
			<div class="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end" :class="$slots.lead ? 'sm:flex-[0_0_auto]' : 'sm:flex-[1_1_36rem]'">
				<ReportGeneratedAt v-if="result.prepared_at" class="max-sm:w-full" :at="result.prepared_at" />
				<component :is="actions" v-if="actions" :values="values" :result="result" :get-rows="engine.all" :ready="canQuery && Boolean(view.length)" />
				<ReportExportActions
					:request-id="state.requestId ?? ''"
					:formats="result.export_formats ?? []"
					:view-rows="canQuery ? view.length : 0"
					:report-rows="result.row_count ?? 0"
					:is-grouped="view.isGrouped"
					:get-view="engine.view"
				/>
				<Button v-if="columnOrder.isCustomized.value" variant="ghost" title="Reset column order" data-reset-columns @click="columnOrder.reset()">
					<Icon name="rotateCcw" :size="14" />
					Reset columns
				</Button>
				<Button variant="outline" :loading="state.status === 'submitting'" :disabled="Boolean(invalid)" :title="refreshLabel" :aria-label="refreshLabel" data-report-refresh @click="start({ force: true })">
					<Icon v-if="state.status !== 'submitting'" name="refresh" :size="14" />
				</Button>
				<ListFilters v-if="drawerFilters.length" :filters="drawerFilters" :values="drawerValues" drawer :clear-applies="!config.manualRun" :title="config.filterTitle" @replace="applyFilters" />
				<div v-for="filter in endFilters" :key="filter.fieldname" class="shrink-0" :data-toolbar-filter="filter.fieldname">
					<FilterControl :filter="filter" :values="values" :model-value="values[filter.fieldname] ?? ''" @update:model-value="setToolbarFilter(filter.fieldname, $event)" />
				</div>
				<Button v-if="config.runLabel" variant="solid" :disabled="Boolean(invalid)" data-report-run @click="start()">
					<Icon name="search" :size="14" />
					{{ config.runLabel }}
				</Button>
			</div>
		</div>
		<AppliedFilters v-if="hasAppliedFilters && !$slots.lead" :filters="drawerFilters" :values="values" @remove="removeFilter" @clear="setFilters(toolbarValues)" />
		<ReportSummary v-if="summary.length && config.showSummary === 'below'" :tiles="summary" />
		<component :is="chart" v-if="chart && result.chart" :config="config" :result="result" :values="values" />
		<ReportStatus
			:status="state.status"
			:error="state.error"
			:is-live="state.isLive"
			:is-working="isWorking"
			@rerun="start({ force: true })"
		/>
		<p v-if="isFlattened" class="flex flex-wrap items-center gap-2 text-sm text-ink-gray-6" data-report-flattened>
			Grouping off while sorted by a column that is not merged.
			<button type="button" class="font-medium text-ink-gray-8 underline underline-offset-4" @click="resetGrouping">Reset to restore</button>
		</p>

		<ListMessage v-if="invalid && !isManualIdle" tone="error" :title="config.label" :message="invalid" />
		<ListMessage v-else-if="isEmpty && !columns.length" :title="emptyText" />
		<ListMessage v-else-if="isIdle && !isIdleTable" :title="config.idleText" />
		<ReportTable
			v-else-if="hasRows || isIdleTable"
			ref="table"
			class="min-h-0 flex-1"
			:columns="hasRows ? columns : idleColumns"
			:header="hasRows ? columnOrder.header.value : []"
			:row-count="rowCount"
			:version="view.version"
			:fetch-rows="engine.rows"
			:totals="canQuery ? view.totals : {}"
			:sort="sort"
			:filters="columnFilters"
			:can-query="canQuery"
			show-filters
			:span-fields="spanFields"
			:is-grouped="view.isGrouped"
			:clickable="isClickable"
			:selected-keys="selection ? selectedKeys : null"
			:row-key="selection?.key"
			:selection-state="selectionState"
			:total-label="config.totalLabel"
			:empty-text="isEmpty ? emptyText : isIdleTable ? config.idleText : ''"
			:row-action="rowAction"
			:variant="isWorkspace ? 'report' : 'list'"
			:reorderable="hasRows"
			:collapsible="view.isCollapsible"
			:is-all-expanded="isAllExpanded"
			@toggle="showGroups(engine.toggle($event))"
			@expand-all="expandAll"
			@reorder="columnOrder.move"
			@sort="onSort"
			@filter="onFilter"
			@row-click="openRow"
			@row-action="onRowAction"
			@select-all="onSelectAll"
		/>
		<p v-if="result.message && hasRows" class="text-sm text-ink-gray-5" data-report-message>{{ result.message }}</p>
		<component :is="selectionBar" v-if="selectionBar && selected.length" :keys="selected" @clear="selected = []" @select-all="selectAll" />
		<component :is="actionDialog.component" v-if="actionDialog" :key="actionDialog.id" v-model:open="isActionDialogOpen" :row="actionDialog.row" />
		<component
			:is="drilldownDialog"
			v-if="drilldownRow"
			:key="JSON.stringify(drilldownFilters)"
			v-model:open="isDrilldownOpen"
			:config="drilldown.report"
			:title="drilldown.title(drilldownRow)"
			:filters="drilldownFilters"
			:modes="drilldown.modes ?? []"
			v-bind="drilldown.dialog ? { context: drilldownContext } : {}"
			@changed="start({ force: true })"
		/>
	</section>
</template>
