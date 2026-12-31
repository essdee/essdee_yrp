<template>
	<DepartmentPage title="Fabric Bill" :back-to="routes.listPath" :back-label="'Fabric Bills'" :show-title="false" flat full-width inline-navigation>
		<WorkspaceLoadError v-if="loadError" :message="loadError" :loading="loading" @retry="load" />
		<div v-else-if="loading" class="fabric-bill-loading erp-empty-state">Loading Fabric Bill…</div>
		<div v-else class="fabric-bill-page">
			<header class="fabric-bill-header">
				<div class="fabric-bill-identity">
					<InlinePageNavigation title-target="fabric-bill-title" />
					<h1 id="fabric-bill-title" class="erp-doc-title">{{ bill.name }}</h1>
					<DocumentStatusBadge :label="bill.status || 'Unclosed'" :tone="bill.status === 'Closed' ? 'success' : 'warning'" />
				</div>
				<div v-if="canAct" class="fabric-bill-actions">
					<Button label="Create Work Order" icon="pi pi-plus" :loading="busy" :disabled="busy" @click="createWorkOrder" />
					<Button label="Link Work Order" icon="pi pi-link" severity="secondary" outlined :disabled="busy" @click="openLink" />
					<Button label="Close Bill" icon="pi pi-lock" severity="secondary" outlined :disabled="busy" @click="openClose" />
				</div>
			</header>
			<Message v-if="pageError" severity="error" :closable="false">{{ pageError }}</Message>
			<section class="fabric-bill-card">
				<dl class="fabric-bill-facts">
					<div class="fabric-bill-facts__lots"><dt>Lots</dt><dd><span v-for="lot in bill.lots" :key="lot" class="fabric-bill-chip"><DocumentLink doctype="SD YRP Lot" :name="lot" /></span><span v-if="!bill.lots?.length">—</span></dd></div>
					<div><dt>Process</dt><dd><DocumentLink doctype="YRP Process" :name="bill.process_name" :label="bill.process_name || '—'" /></dd></div>
					<div><dt>Supplier</dt><dd :title="bill.supplier || ''"><DocumentLink doctype="Supplier" :name="bill.supplier" :label="supplierLabel(bill)" /></dd></div>
					<div class="fabric-bill-facts__wide"><dt>Comments</dt><dd class="fabric-bill-comments">{{ bill.comments || "—" }}</dd></div>
					<div><dt>Status</dt><dd>{{ bill.status || "Unclosed" }}</dd></div>
					<div><dt>Work Order</dt><dd><RouterLink v-if="bill.work_order" :to="{ name: routes.workOrderView, params: { workOrderId: bill.work_order } }">{{ bill.work_order }}</RouterLink><span v-else>—</span><small v-if="bill.work_order && bill.work_order_status"> · {{ bill.work_order_status }}</small></dd></div>
					<div><dt>Created</dt><dd>{{ formatDisplayDatetime(bill.creation) }} · {{ bill.owner }}</dd></div>
				</dl>
			</section>
			<section class="fabric-bill-card">
				<h2 class="fabric-bill-section-title">Images</h2>
				<FabricBillImages :images="bill.images || []" />
			</section>
		</div>
		<Dialog v-model:visible="linkVisible" modal header="Link Work Order" :style="{ width: 'min(460px, 94vw)' }">
			<p class="fabric-bill-dialog-text">Work Orders of this bill's lots and supplier. A submitted one closes the bill now; a draft closes it when submitted.</p>
			<Message v-if="!linkable" severity="warn" :closable="false">Set lots and supplier first</Message>
			<LinkField v-model="linkTarget" doctype="YRP Work Order" label="Work Order" show-clear :allow-create="false" :search-handler="searchWorkOrders" :empty-message="linkable ? 'No matching Work Orders' : 'Set lots and supplier first'" :disabled="busy || !linkable" />
			<Message v-if="linkError" severity="error" :closable="false" class="fabric-bill-dialog-error">{{ linkError }}</Message>
			<template #footer>
				<Button label="Cancel" severity="secondary" text :disabled="busy" @click="linkVisible = false" />
				<Button label="Link" icon="pi pi-link" :loading="busy" :disabled="!linkTarget || busy || !linkable" @click="confirmLink" />
			</template>
		</Dialog>
		<DocumentConfirmationDialog :visible="closeVisible" title="Close Fabric Bill" :message="`Close ${bill.name} without a Work Order? It cannot be reopened here.`" confirm-label="Close Bill" confirm-icon="pi pi-lock" cancel-label="Keep Open" severity="warn" :busy="busy" @update:visible="closeVisible = $event" @confirm="confirmClose">
			<Message v-if="closeError" severity="error" :closable="false" class="fabric-bill-dialog-error">{{ closeError }}</Message>
		</DocumentConfirmationDialog>
	</DepartmentPage>
</template>

<script setup>
import Button from "primevue/button"
import Dialog from "primevue/dialog"
import Message from "primevue/message"
import { useToast } from "primevue/usetoast"
import { computed, ref, watch } from "vue"
import { RouterLink, useRoute, useRouter } from "vue-router"

import { closeFabricBill, getFabricBill, getFabricBillWorkOrderDefaults, linkFabricBillWorkOrder, searchFabricBillWorkOrders } from "../../api/fabricBill.js"
import DocumentLink from "../../components/common/DocumentLink.vue"
import DepartmentPage from "../../components/DepartmentPage.vue"
import LinkField from "../../components/common/LinkField.vue"
import WorkspaceLoadError from "../../components/common/WorkspaceLoadError.vue"
import DocumentConfirmationDialog from "../../components/documents/DocumentConfirmationDialog.vue"
import DocumentStatusBadge from "../../components/documents/DocumentStatusBadge.vue"
import InlinePageNavigation from "../../components/navigation/InlinePageNavigation.vue"
import { formatDisplayDatetime } from "../../utils/dateFormat.js"
import { stageNewDocumentDefaults } from "../../utils/newDocumentDefaults.js"
import FabricBillImages from "./FabricBillImages.vue"
import { canActOnWorkOrder, canLinkWorkOrder, fabricBillRoutesFor, supplierLabel, workOrderDefaults, workOrderOption } from "./fabricBillViews.js"

/** Read-only Fabric Bill; staff create or link the Work Order that closes it, or close it without one. */
const props = defineProps({ fabricBillId: { type: String, default: "" }, departmentKey: { type: String, default: "merch" } })
const routes = fabricBillRoutesFor(props.departmentKey)
const route = useRoute()
const router = useRouter()
const toast = useToast()
const bill = ref({})
const loading = ref(true)
const busy = ref(false)
const loadError = ref("")
const pageError = ref("")
const linkVisible = ref(false)
const linkTarget = ref("")
const linkError = ref("")
const closeVisible = ref(false)
const closeError = ref("")
const canAct = computed(() => canActOnWorkOrder(bill.value))
const linkable = computed(() => canLinkWorkOrder(bill.value))

watch(() => props.fabricBillId, (name) => { if (name !== bill.value.name) load() }, { immediate: true })

async function load() {
	loading.value = true; loadError.value = ""; pageError.value = ""
	try { bill.value = (await getFabricBill(props.fabricBillId)) || {} }
	catch (reason) { loadError.value = reason?.message || "Unable to load the Fabric Bill." }
	finally { loading.value = false }
}
async function createWorkOrder() {
	busy.value = true; pageError.value = ""
	try {
		const defaults = workOrderDefaults(await getFabricBillWorkOrderDefaults(bill.value.name))
		stageNewDocumentDefaults("YRP Work Order", defaults, route.fullPath)
		await router.push({ name: routes.workOrderNew, query: { fabric_bill: bill.value.name } })
	} catch (reason) {
		pageError.value = reason?.message || "The Work Order could not be prepared."
	} finally {
		busy.value = false
	}
}
function openLink() { linkTarget.value = ""; linkError.value = ""; linkVisible.value = true }
async function searchWorkOrders(text) {
	if (!linkable.value) return []
	return (await searchFabricBillWorkOrders(bill.value.name, text)).map(workOrderOption)
}
function openClose() { closeError.value = ""; closeVisible.value = true }
async function confirmClose() {
	busy.value = true; closeError.value = ""
	try {
		await closeFabricBill(bill.value.name)
		bill.value = (await getFabricBill(bill.value.name)) || {}
		closeVisible.value = false
		toast.add({ severity: "success", summary: "Fabric Bill closed", life: 3000 })
	} catch (reason) {
		closeError.value = reason?.message || "The Fabric Bill could not be closed."
	} finally {
		busy.value = false
	}
}
async function confirmLink() {
	busy.value = true; linkError.value = ""
	try {
		bill.value = await linkFabricBillWorkOrder(bill.value.name, linkTarget.value)
		linkVisible.value = false
		toast.add({ severity: "success", summary: bill.value.status === "Closed" ? "Linked · Fabric Bill closed" : "Linked · closes when the Work Order is submitted", life: 3500 })
	} catch (reason) {
		linkError.value = reason?.message || "The Work Order could not be linked."
	} finally {
		busy.value = false
	}
}
</script>

<style scoped>
.fabric-bill-page { width: 100%; min-width: 0; padding-bottom: var(--erp-space-3); }
.fabric-bill-header { display: flex; align-items: center; justify-content: space-between; gap: 16px; flex-wrap: wrap; margin-bottom: var(--erp-space-3); }
.fabric-bill-identity, .fabric-bill-actions { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-width: 0; }
.fabric-bill-identity h1 { margin: 0; }
.fabric-bill-card { display: grid; gap: var(--erp-space-3); border: 1px solid var(--erp-border); border-radius: var(--erp-panel-radius); background: var(--erp-surface); padding: 18px; margin-bottom: var(--erp-space-3); }
.fabric-bill-facts { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 14px 16px; margin: 0; }
.fabric-bill-facts__lots { grid-column: span 2; }
.fabric-bill-facts__wide { grid-column: 1 / -1; }
.fabric-bill-facts dt { color: var(--erp-text-secondary); font-size: var(--erp-font-size-caption); }
.fabric-bill-facts dd { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin: 4px 0 0; font-weight: 600; overflow-wrap: anywhere; }
.fabric-bill-facts small { font-weight: 400; color: var(--erp-text-muted); }
.fabric-bill-chip { padding: 2px 10px; border: 1px solid var(--erp-border); border-radius: var(--erp-pill-radius); background: var(--erp-surface-muted); font-weight: 500; }
.fabric-bill-comments { white-space: pre-wrap; font-weight: 400 !important; }
.fabric-bill-section-title { margin: 0; font-size: 1rem; }
.fabric-bill-dialog-text { margin-top: 0; color: var(--erp-text-secondary); }
.fabric-bill-dialog-error { margin-top: var(--erp-space-2); }
.fabric-bill-loading { padding: 28px; text-align: center; }
@media (max-width: 760px) { .fabric-bill-card { padding: 12px; } .fabric-bill-facts__lots { grid-column: 1 / -1; } }
</style>
