<script setup>
import { computed, defineAsyncComponent, reactive, ref, useTemplateRef, watch } from "vue"
import { RouterLink, useRoute, useRouter } from "vue-router"
import ListTabs from "@/components/list/ListTabs.vue"
import ListView from "@/components/list/ListView.vue"
import IconButton from "@/components/common/IconButton.vue"
import Icon from "@/components/ui/Icon.vue"
import { canAccessItem } from "@/permissions"
import { getActiveTab, getTabCount, getVisibleTabs, getSharedReportFilters } from "@/config/workspaces/tabs"
import { takeCountPrefetch } from "../../portalListPrefetch.js"
import { markSalesPortalReady } from "../../portalReadiness.js"

/** One workspace: header, a flat tab strip kept in `?tab=` (none for a `tabless` single-screen page), the active list, report or page, and document dialogs. */
const route = useRoute()
const router = useRouter()
const ReportView = defineAsyncComponent(() => import("@/components/report/ReportView.vue").then((m) => m.default))
const InvoicePreviewDialog = defineAsyncComponent(() => import("@/components/detail/invoices/InvoicePreviewDialog.vue"))
const invoiceOpen = computed({
	get: () => workspace.value.key === "packing-slips" && route.query.panel === "invoice" && Boolean(route.params.name) && Boolean(route.query.action),
	set: (open) => {
		if (open) return
		const { panel, action, ...query } = route.query
		router.replace({ query })
	},
})
const listView = useTemplateRef("listView")
const counts = reactive({})
const selection = ref([])

const workspace = computed(() => route.meta.workspace)
const tabs = computed(() => getVisibleTabs(workspace.value))
const active = computed(() => getActiveTab(workspace.value, route.query.tab))
const panelOpen = computed(() => active.value?.panelQuery?.some((key) => route.query[key]))
const defaultTab = computed(() => getActiveTab(workspace.value, undefined))
const tabCounts = computed(() => {
	const entries = tabs.value.map((tab) => [tab.key, getTabCount(tab, counts)]).filter(([, count]) => count !== undefined)
	return Object.fromEntries(entries)
})
/** An action naming a `tab` shows only on that tab, e.g. "New Customer" on Customers. */
const actions = computed(() =>
	(workspace.value.actions ?? []).filter((action) => (!action.tab || action.tab === active.value?.key) && canAccessItem(action)),
)
const selectionActions = computed(() => workspace.value.selectionActions && defineAsyncComponent(workspace.value.selectionActions))
/** Fusion workspaces differ in tab size, tab strip inset and content padding; `frame` in the workspace config names them. */
const TAB_INSETS = { none: "", narrow: "px-1 sm:px-3", wide: "px-3" }
const CONTENT_INSETS = { none: "", md: "p-4 sm:px-[18px] sm:pt-6 sm:pb-[18px]", lg: "p-4 sm:px-[30px] sm:pt-[26px] sm:pb-[30px]" }
const frame = computed(() => ({ tabSize: "md", tabInset: "narrow", contentInset: "md", ...workspace.value.frame }))
/** Fusion's estimated count reads `1000+`; a click on the tab count or the badge loads the exact count. */
const isApproximate = computed(() => Boolean(listView.value?.isApproximate))
const badge = computed(() => {
	const count = active.value && tabCounts.value[active.value.key]
	return active.value?.badge && count ? `${count}${isApproximate.value ? "+" : ""} ${active.value.badge}` : ""
})

watch(() => active.value?.key, () => (selection.value = []))
watch(
	() => active.value?.type,
	(type) => {
		if (type && type !== "list") markSalesPortalReady()
	},
	{ immediate: true },
)

/** Fusion keeps the count of every loaded list tab, and loads Pending Orders on open (`preloadCount`) unless its list loads it. */
function setCounts(listKey, values) {
	counts[listKey] = { ...counts[listKey], ...values }
}

async function preloadCount(tab) {
	const prefetched = takeCountPrefetch(tab.list.key, tab.fixedTab)
	let count = prefetched ? await prefetched : null
	if (count === null) count = await tab.list.tabs.find((item) => item.key === tab.fixedTab).count({ filters: [], limit: 0 })
	setCounts(tab.list.key, { [tab.fixedTab]: count })
}

watch(() => workspace.value.key, () => tabs.value.filter((tab) => tab.preloadCount && tab.key !== active.value?.key).forEach(preloadCount), { immediate: true })

async function onSelectionDone({ retained = [] } = {}) {
	await listView.value?.reload()
	listView.value?.setSelection(retained)
}

/** Tabs showing the same list, or sharing a `filterGroup`, keep their filters; any other switch starts clean. */
function selectTab(key) {
	const next = tabs.value.find((tab) => tab.key === key)
	const sharesFilters = Boolean(next.filterGroup) && next.filterGroup === active.value?.filterGroup
	const keepsFilters = (next.list && next.list.key === active.value?.list?.key) || sharesFilters
	const { tab, document: _document, panel, action, packed_item, report_panel, ...rest } = route.query
	const tabQuery = key === defaultTab.value?.key ? {} : { tab: key }
	const navigate = active.value?.preserveHistory || next.preserveHistory ? router.push : router.replace
	navigate({ name: workspace.value.key, query: keepsFilters ? { ...(sharesFilters ? getSharedReportFilters(active.value, next, rest) : rest), ...tabQuery } : tabQuery })
}
</script>

<template>
	<section class="flex h-full min-h-0 flex-col" :data-workspace="workspace.key">
		<header class="flex min-h-15 items-center justify-between gap-4 border-b border-outline-gray-1 bg-surface-cards px-4 py-2.5 max-md:flex-wrap max-md:gap-x-3 max-md:gap-y-2 max-md:px-3 in-data-[density=compact]:min-h-10 in-data-[density=compact]:py-1">
			<div class="flex min-w-[min(12rem,100%)] flex-[1_1_12rem] items-center gap-2.5">
				<span class="grid size-8 shrink-0 place-items-center rounded-md border border-outline-gray-1 bg-surface-gray-1 text-accent" aria-hidden="true">
					<Icon :name="workspace.icon" :size="18" />
				</span>
				<div class="flex min-w-0 flex-col">
					<div class="flex min-w-0 items-center gap-2">
						<h1 class="truncate text-lg leading-[1.4] font-semibold tracking-[-0.015em] text-ink-gray-9">{{ workspace.title }}</h1>
						<span
							v-if="badge"
							class="shrink-0 rounded-full bg-surface-gray-2 px-2 py-0.5 text-[11px] font-medium text-ink-gray-6 tabular-nums"
							:class="isApproximate && 'cursor-pointer underline decoration-dotted hover:text-accent'"
							:title="isApproximate ? 'Click to load exact count' : undefined"
							data-workspace-badge
							@click="isApproximate && listView.loadExactCount()"
						>
							{{ badge }}
						</span>
					</div>
					<p v-if="workspace.subtitle" class="truncate text-xs text-ink-gray-5">{{ workspace.subtitle }}</p>
				</div>
			</div>
			<div class="ml-auto flex shrink-0 items-center justify-end gap-2">
				<!-- Tabs whose Fusion filters sit in the page header teleport them here. -->
				<div class="flex items-center gap-2 empty:hidden" data-workspace-header-slot />
				<component
					:is="selectionActions"
					v-if="selectionActions && selection.length"
					:rows="selection"
					:tab="active?.fixedTab ?? ''"
					@done="onSelectionDone"
				/>
				<IconButton
					v-for="action in actions"
					:key="action.key"
					:as="RouterLink"
					:to="action.to"
					:variant="action.variant ?? 'solid'"
					:icon="action.icon"
					:label="action.label"
					:data-workspace-action="action.key"
				/>
			</div>
		</header>
		<ListTabs
			v-if="active && !workspace.tabless"
			class="bg-surface-cards"
			:class="TAB_INSETS[frame.tabInset]"
			:size="frame.tabSize"
			:model-value="active.key"
			:tabs="tabs"
			:counts="tabCounts"
			:is-approximate="isApproximate"
			@update:model-value="selectTab"
			@load-exact-count="listView.loadExactCount()"
		/>

		<div class="flex min-h-0 flex-1 flex-col" :class="CONTENT_INSETS[frame.contentInset]" data-workspace-content>
			<!-- A list tab's `header` (e.g. the Process audit dashboard) scrolls with its list. -->
			<div v-if="active?.type === 'list' && !panelOpen" class="flex min-h-0 flex-1 flex-col" :class="active.header && 'gap-4 overflow-y-auto'">
				<component :is="active.header" v-if="active.header" />
				<ListView
					ref="listView"
					:key="active.list.key"
					:config="active.list"
					embedded
					:fixed-tab="active.fixedTab ?? ''"
					:tab-key="active.fixedTab ? 'tab' : 'subtab'"
					:class="active.header ? 'min-h-[70dvh] shrink-0' : 'min-h-0 flex-1'"
					@counts="setCounts(active.list.key, $event)"
					@selection="selection = $event"
				/>
			</div>
			<component :is="active.panel" v-else-if="panelOpen" class="min-h-0 flex-1 overflow-y-auto" />
			<ReportView v-else-if="active?.type === 'report'" :key="active.key" :config="active.report" class="min-h-0 flex-1" />
			<component :is="active.component" v-else-if="active?.type === 'component'" class="min-h-0 flex-1" />
		</div>

		<InvoicePreviewDialog v-if="invoiceOpen" v-model:open="invoiceOpen" :packing-slip="String(route.params.name)" :expected-invoice="String(route.query.action)" />
		<RouterView v-slot="{ Component }">
			<component :is="Component" @changed="listView?.reload()" />
		</RouterView>
	</section>
</template>
