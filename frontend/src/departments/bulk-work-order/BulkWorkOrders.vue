<template>
	<DepartmentPage title="Bulk Work Orders" :back-to="backTo" :back-label="backLabel" :show-title="false" flat full-width inline-navigation>
		<section class="bulk-work-orders erp-workspace" aria-label="Bulk Work Orders">
			<ListView
				:doctype="BULK_WORK_ORDER_DOCTYPE"
				title="Bulk Work Orders"
				search-placeholder="Search Bulk Work Orders…"
				name-column-label="Name"
				row-mark="BWO"
				min-table-width="880px"
				status-field="status"
				:status-options="STATUS_OPTIONS"
				:default-columns="COLUMNS"
				:column-labels="COLUMN_LABELS"
				viewport-bounded
				clickable
				@row-click="open"
			>
				<template #toolbar-actions>
					<Button v-if="canCreate" label="New Bulk Work Order" icon="pi pi-plus" @click="router.push({ name: routeNames.new })" />
				</template>
				<template #cell-status="{ value }"><DocumentStatusBadge :label="value || 'Draft'" /></template>
				<template #cell-total_lots="{ row, value }">
					<span class="bulk-work-orders__lots" @click.stop>
						<HoverCard :title="`Lots in ${row.name}`" align="right" @show="loadLots(row.name)">
							<span class="bulk-work-orders__count">{{ value || 0 }}</span>
							<template #card>
								<span v-if="!lotsByName[row.name]">Loading lots…</span>
								<span v-else-if="lotsByName[row.name].error">{{ lotsByName[row.name].error }}</span>
								<span v-else class="bulk-work-orders__lot-list"><span v-for="lot in lotsByName[row.name].lots" :key="lot">{{ lot }}</span></span>
							</template>
						</HoverCard>
					</span>
				</template>
			</ListView>
		</section>
	</DepartmentPage>
</template>

<script setup>
import Button from "primevue/button"
import { reactive } from "vue"
import { useRouter } from "vue-router"

import { getBulkWorkOrderLots } from "../../api/bulkWorkOrder.js"
import DepartmentPage from "../../components/DepartmentPage.vue"
import ListView from "../../components/common/ListView.vue"
import DocumentStatusBadge from "../../components/documents/DocumentStatusBadge.vue"
import { openListDocument } from "../../router/listDocumentNavigation.js"
import { canCreateDoctype } from "../../utils/linkTarget.js"
import { BULK_WORK_ORDER_DOCTYPE } from "./bulkWorkOrder.js"
import HoverCard from "./HoverCard.vue"

const props = defineProps({
	backTo: { type: String, required: true },
	backLabel: { type: String, required: true },
	routeNames: { type: Object, required: true },
})

const STATUS_OPTIONS = ["Draft", "Submitted", "Cancelled"]
const COLUMNS = ["supplier", "process_name", "source_location", "total_lots", "wo_date", "status"]
const COLUMN_LABELS = { process_name: "Process", source_location: "Source Location", total_lots: "Lots", wo_date: "WO Date" }
const router = useRouter()
const canCreate = canCreateDoctype(BULK_WORK_ORDER_DOCTYPE)

const lotsByName = reactive({})

/** Loads a row's lot numbers once, when its Lots card first opens. */
async function loadLots(name) {
	if (lotsByName[name]) return
	try { lotsByName[name] = { lots: await getBulkWorkOrderLots(name) || [] } }
	catch (reason) { lotsByName[name] = { error: reason?.message || "Unable to load the lots." } }
}

function open(row, snapshot) {
	return openListDocument(router, row, snapshot, { routeName: props.routeNames.view, paramName: "bulkWorkOrderId" })
}
</script>

<style scoped>
.bulk-work-orders { width: 100%; min-width: 0; padding: 2px 0 var(--erp-space-5); }
.bulk-work-orders__lots { display: inline-flex; }
.bulk-work-orders__count { padding: 1px 9px; border: 1px dashed var(--erp-border-strong, var(--erp-border)); border-radius: var(--erp-pill-radius); font-variant-numeric: tabular-nums; font-weight: var(--erp-font-weight-semibold); cursor: help; }
.bulk-work-orders__lot-list { display: flex; flex-wrap: wrap; gap: 4px 6px; }
.bulk-work-orders__lot-list span { padding: 1px 7px; border-radius: var(--erp-radius-sm); background: var(--erp-surface-soft); font-family: var(--erp-font-mono, monospace); font-size: var(--erp-font-size-caption); }
</style>
