<template>
	<DepartmentPage title="Fabric Bills" :back-to="routes.departmentPath" :back-label="routes.department" :show-title="false" flat full-width inline-navigation>
		<section class="fabric-bills erp-card" aria-label="Fabric Bills">
			<header class="fabric-bills__header">
				<div class="fabric-bills__identity"><InlinePageNavigation title-target="fabric-bills-title" /><div><span class="erp-eyebrow">{{ routes.department }}</span><h1 id="fabric-bills-title" class="erp-doc-title">Fabric Bills</h1></div></div>
				<div class="fabric-bills__toolbar">
					<SelectButton v-model="status" :options="statusOptions" option-label="label" option-value="value" :allow-empty="false" aria-label="Status" @change="reload" />
					<InputText v-model="search" placeholder="Search bill, lot, supplier or process…" aria-label="Search Fabric Bills" @input="queueReload" />
				</div>
			</header>
			<WorkspaceLoadError v-if="error" :message="error" :loading="loading" @retry="reload" />
			<div v-else class="fabric-bills__table-wrap">
				<table class="fabric-bills__table">
					<thead><tr><th>Fabric Bill</th><th>Lots</th><th>Process</th><th>Supplier</th><th>Status</th><th>Work Order</th><th>Images</th><th>Created</th></tr></thead>
					<tbody>
						<tr v-for="row in rows" :key="row.name" class="fabric-bills__row" tabindex="0" @click="open(row)" @keydown.enter="open(row)">
							<td><strong>{{ row.name }}</strong></td>
							<td :title="(row.lots || []).join(', ')">{{ lotsSummary(row.lots) }}</td>
							<td>{{ row.process_name || "—" }}</td>
							<td :title="row.supplier || ''">{{ supplierLabel(row) }}</td>
							<td><DocumentStatusBadge :label="row.status || 'Unclosed'" :tone="row.status === 'Closed' ? 'success' : 'warning'" /></td>
							<td>{{ row.work_order || "—" }}</td>
							<td><span class="fabric-bills__images"><img v-if="row.thumbnail" :src="row.thumbnail" alt="" loading="lazy" />{{ imageCountLabel(row.image_count) }}</span></td>
							<td>{{ formatDisplayDate(row.creation) }}</td>
						</tr>
						<tr v-if="!loading && !rows.length"><td colspan="8" class="fabric-bills__empty">No Fabric Bills found.</td></tr>
						<tr v-if="loading"><td colspan="8" class="fabric-bills__empty">Loading Fabric Bills…</td></tr>
					</tbody>
				</table>
				<div v-if="hasMore && !loading" class="fabric-bills__more"><Button label="Load more" severity="secondary" outlined @click="loadMore" /></div>
			</div>
		</section>
	</DepartmentPage>
</template>

<script setup>
import Button from "primevue/button"
import InputText from "primevue/inputtext"
import SelectButton from "primevue/selectbutton"
import { onBeforeUnmount, onMounted, ref } from "vue"
import { useRouter } from "vue-router"

import { getFabricBills } from "../../api/fabricBill.js"
import DepartmentPage from "../../components/DepartmentPage.vue"
import WorkspaceLoadError from "../../components/common/WorkspaceLoadError.vue"
import DocumentStatusBadge from "../../components/documents/DocumentStatusBadge.vue"
import InlinePageNavigation from "../../components/navigation/InlinePageNavigation.vue"
import { formatDisplayDate } from "../../utils/dateFormat.js"
import { imageCountLabel, lotsSummary, supplierLabel, fabricBillRoutesFor } from "./fabricBillViews.js"

const PAGE_LENGTH = 50
const props = defineProps({ departmentKey: { type: String, default: "merch" } })
const routes = fabricBillRoutesFor(props.departmentKey)
const router = useRouter()
const statusOptions = [{ label: "Unclosed", value: "Unclosed" }, { label: "Closed", value: "Closed" }, { label: "All", value: "" }]
const status = ref("Unclosed")
const search = ref("")
const rows = ref([])
const hasMore = ref(false)
const loading = ref(true)
const error = ref("")
let sequence = 0
let timer = null

async function fetchPage(start) {
	const current = ++sequence
	loading.value = true
	error.value = ""
	try {
		const result = await getFabricBills({ status: status.value, search: search.value.trim(), start, pageLength: PAGE_LENGTH })
		if (current !== sequence) return
		rows.value = start ? [...rows.value, ...(result.rows || [])] : result.rows || []
		hasMore.value = Boolean(result.has_more)
	} catch (reason) {
		if (current === sequence) error.value = reason?.message || "Unable to load Fabric Bills."
	} finally {
		if (current === sequence) loading.value = false
	}
}
function reload() { clearTimeout(timer); return fetchPage(0) }
function loadMore() { return fetchPage(rows.value.length) }
function queueReload() { clearTimeout(timer); timer = setTimeout(reload, 300) }
function open(row) { router.push({ name: routes.view, params: { fabricBillId: row.name } }) }

onMounted(reload)
onBeforeUnmount(() => clearTimeout(timer))
</script>

<style scoped>
.fabric-bills { display: grid; gap: var(--erp-space-3); padding: 18px; min-width: 0; }
.fabric-bills__header { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px; }
.fabric-bills__identity, .fabric-bills__toolbar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; min-width: 0; }
.fabric-bills__identity h1 { margin: 0; }
.fabric-bills__table-wrap { overflow-x: auto; min-width: 0; }
.fabric-bills__table { width: 100%; border-collapse: collapse; font-size: var(--erp-font-size-body, 14px); }
.fabric-bills__table th { text-align: left; font-weight: 600; color: var(--erp-text-secondary); padding: 8px 10px; border-bottom: 1px solid var(--erp-border); white-space: nowrap; }
.fabric-bills__table td { padding: 8px 10px; border-bottom: 1px solid var(--erp-border); vertical-align: middle; }
.fabric-bills__row { cursor: pointer; }
.fabric-bills__row:hover, .fabric-bills__row:focus-visible { background: var(--erp-surface-muted); outline: none; }
.fabric-bills__images { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
.fabric-bills__images img { width: 36px; height: 36px; object-fit: cover; border-radius: var(--erp-control-radius); border: 1px solid var(--erp-border); }
.fabric-bills__empty { text-align: center; color: var(--erp-text-muted); padding: 24px; }
.fabric-bills__more { display: flex; justify-content: center; padding-top: var(--erp-space-2); }
@media (max-width: 640px) { .fabric-bills { padding: 12px; } .fabric-bills__toolbar { width: 100%; } }
</style>
