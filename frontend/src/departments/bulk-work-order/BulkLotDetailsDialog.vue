<template>
	<Dialog :visible="visible" modal class="erp-dialog--lg bulk-lot-details" :header="title" @update:visible="emit('update:visible', $event)">
		<div class="bulk-lot-details__body">
			<p class="bulk-lot-details__sub">
				<template v-if="details?.work_order">Work Order <DocumentLink doctype="YRP Work Order" :name="details.work_order" /> · {{ processName }} · {{ supplier }}</template>
				<template v-else>Preview: what the Work Order will contain · {{ processName }}</template>
			</p>
			<SelectButton v-model="tab" :options="TABS" option-label="label" option-value="value" :allow-empty="false" aria-label="Details section" />
			<div v-if="loading" role="status" aria-live="polite"><Skeleton height="220px" /></div>
			<Message v-else-if="error" severity="error" :closable="false">{{ error }}</Message>
			<section v-else-if="details" class="bulk-lot-details__section">
				<h3>{{ tab === "deliverables" ? "Deliverables" : "Receivables" }} <small>{{ tab === "deliverables" ? "Sent to the supplier" : "Expected back from the supplier" }}</small></h3>
				<WorkOrderItemMatrix :groups="tab === 'deliverables' ? details.deliverable_details : details.receivable_details" />
			</section>
		</div>
		<template #footer>
			<Button label="Close" severity="secondary" text @click="emit('update:visible', false)" />
			<Button v-if="details?.work_order" label="Open Work Order" icon="pi pi-eye" @click="openWorkOrder" />
		</template>
	</Dialog>
</template>

<script setup>
import Button from "primevue/button"
import Dialog from "primevue/dialog"
import Message from "primevue/message"
import SelectButton from "primevue/selectbutton"
import Skeleton from "primevue/skeleton"
import { computed, ref, watch } from "vue"
import { useRouter } from "vue-router"

import { previewBulkLot } from "../../api/bulkWorkOrder.js"
import DocumentLink from "../../components/common/DocumentLink.vue"
import { webDocumentRoute } from "../../router/webDocumentRoutes.js"
import WorkOrderItemMatrix from "../fabric-store/WorkOrderItemMatrix.vue"

const props = defineProps({
	visible: { type: Boolean, default: false },
	bulkName: { type: String, default: "" },
	row: { type: Object, default: null },
	processName: { type: String, default: "" },
	supplier: { type: String, default: "" },
})
const emit = defineEmits(["update:visible"])
const TABS = [{ label: "Deliverables", value: "deliverables" }, { label: "Receivables", value: "receivables" }]
const router = useRouter()
const tab = ref("deliverables")
const details = ref(null)
const loading = ref(false)
const error = ref("")
const title = computed(() => props.row ? [props.row.lot, props.row.item_name || props.row.item].filter(Boolean).join(" · ") : "Lot Details")

async function load() {
	tab.value = "deliverables"
	details.value = null
	error.value = ""
	loading.value = true
	try { details.value = await previewBulkLot(props.bulkName, props.row.name) }
	catch (reason) { error.value = reason?.message || "Unable to calculate the Deliverables and Receivables." }
	finally { loading.value = false }
}

function openWorkOrder() { router.push(webDocumentRoute("YRP Work Order", details.value.work_order)) }

watch(() => props.visible, (visible) => { if (visible && props.row) load() })
</script>

<style scoped>
.bulk-lot-details__body { display: grid; min-width: 0; gap: var(--erp-space-3); }
.bulk-lot-details__sub { margin: 0; color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); }
.bulk-lot-details__section { display: grid; min-width: 0; gap: var(--erp-space-2); }
.bulk-lot-details__section h3 { display: flex; flex-wrap: wrap; align-items: baseline; gap: 8px; margin: 0; font-size: var(--erp-font-size-section); }
.bulk-lot-details__section h3 small { color: var(--erp-text-muted); font-size: var(--erp-font-size-min); font-weight: var(--erp-font-weight-regular); }
</style>
