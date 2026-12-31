<template>
	<DepartmentPage title="Work Order Assignment" :back-to="routes.listPath" back-label="Work Order Assignments" :show-title="false" flat full-width inline-navigation>
		<WorkspaceLoadError v-if="loadError" :message="loadError" :loading="loading" @retry="load" />
		<div v-else-if="loading" class="woa-page__loading" role="status"><Skeleton height="120px" /><Skeleton height="260px" /></div>
		<div v-else class="woa-page">
			<header class="woa-page__head">
				<div class="woa-page__identity">
					<InlinePageNavigation title-target="woa-title" />
					<h1 id="woa-title" class="erp-doc-title">{{ record.name || "New Work Order Assignment" }}</h1>
					<DocumentStatusBadge :label="record.status || 'Draft'" :tone="STATUS_TONES[record.status || 'Draft']" />
					<span v-if="dirty && editable" class="woa-unsaved">Not Saved</span>
				</div>
				<DocumentActionStrip :actions="actions" :doctype="WO_ASSIGNMENT_DOCTYPE" :docname="record.name || ''" />
			</header>
			<Message v-if="pageError" severity="error" :closable="false">{{ pageError }}</Message>

			<section v-if="editable" class="woa-card woa-fields">
				<LinkField :model-value="values.process_name" label="Process *" doctype="YRP Process" required :allow-create="false" show-clear :disabled="busy" @update:model-value="changeProcess" />
				<LinkField v-model="values.supplier" label="Supplier *" doctype="Supplier" required :allow-create="false" show-clear :disabled="busy" />
				<DateField v-model="values.assignment_date" label="Assignment Date" :disabled="busy" />
			</section>
			<div v-else class="woa-facts">
				<span>Process <b><DocumentLink doctype="YRP Process" :name="record.process_name" /></b></span><span>Supplier <b><DocumentLink doctype="Supplier" :name="record.supplier" /></b></span><span>Date <b>{{ formatDisplayDate(record.assignment_date) }}</b></span>
				<span>Total <b>{{ formatQuantity(total, uom) }}</b></span><span>By <b>{{ record.owner_name }}</b></span>
			</div>

			<section class="woa-card">
				<div class="woa-card__head">
					<h2>Lots</h2><span class="woa-muted">{{ lotNames.length }} lot{{ lotNames.length === 1 ? "" : "s" }} · {{ formatQuantity(total, uom) }}</span>
					<Button v-if="editable" label="Add Lot" icon="pi pi-plus" size="small" class="woa-card__action" :disabled="busy || !values.process_name" @click="openLot('')" />
				</div>
				<div v-if="!lots.length" class="woa-empty">No lots added</div>
				<article v-for="lot in lotNames" :key="lot" class="woa-lot">
					<div class="woa-lot__head"><strong><DocumentLink doctype="SD YRP Lot" :name="lot" :new-tab="editable" /></strong><span class="woa-muted">{{ linesOf(lot)[0].lot_item }}</span><span class="woa-lot__qty">{{ formatQuantity(sum(linesOf(lot)), uom) }}</span></div>
					<div v-for="line in linesOf(lot)" :key="line.item" class="woa-fabric">
						<div class="woa-fabric__head">
							<span><DocumentLink doctype="Item" :name="line.item" :new-tab="editable" /></span>
							<DocumentStatusBadge v-if="isSubmitted" :label="line.line_status" :tone="STATUS_TONES[line.line_status]" />
							<span class="woa-muted woa-fabric__qty">{{ formatQuantity(line.quantity, uom) }}</span>
						</div>
						<div class="woa-fabric__rate"><span class="woa-muted">Rate</span> <b>{{ line.rate ? formatRate(line.rate) : "Not set" }}</b><template v-if="line.process_cost"><span class="woa-muted"> · Process Cost</span> <RouterLink :to="routes.processCostPath(line.process_cost)">{{ line.process_cost }}</RouterLink></template></div>
						<div class="woa-combos"><div v-for="combo in cellSummary(line.cells, fabricOf(line))" :key="combo.row"><b>{{ combo.row }}</b><span>{{ combo.text }} <span class="woa-muted">· {{ formatQuantity(combo.quantity, uom) }}</span></span></div></div>
						<div v-if="!editable" class="woa-fabric__actions">
							<RouterLink v-if="line.work_order" :to="routes.workOrderPath(line.work_order)">{{ line.work_order }}</RouterLink><span v-if="line.work_order" class="woa-muted">{{ line.work_order_status }}</span>
							<RouterLink v-if="line.bulk_work_order" :to="routes.bulkWorkOrderPath(line.bulk_work_order)">{{ line.bulk_work_order }}</RouterLink><span v-if="line.bulk_work_order" class="woa-muted">Bulk Work Order · {{ line.bulk_work_order_status }}</span>
							<span v-if="line.close_reason" class="woa-muted">Closed by {{ line.closed_by }} · {{ formatDisplayDatetime(line.closed_on) }} · {{ line.close_reason }}</span>
							<Button v-if="isSubmitted && line.line_status === 'Open' && openLines.length > 1" label="Create Work Order for this lot" size="small" severity="secondary" outlined :disabled="busy" @click="openWorkOrder([line], false)" />
							<Button v-if="isSubmitted && canClose && isClosable(line)" label="Close line" size="small" severity="danger" text :disabled="busy" @click="openClose([line])" />
						</div>
					</div>
					<div v-if="editable" class="woa-lot__actions"><Button label="Edit" size="small" severity="secondary" outlined :disabled="busy" @click="openLot(lot)" /><Button label="Remove" size="small" severity="danger" text :disabled="busy" @click="removeLot(lot)" /></div>
				</article>
			</section>

			<section v-if="activity.length" class="woa-card">
				<h2>Activity</h2>
				<ul class="woa-timeline"><li v-for="(entry, index) in activity" :key="index"><span>{{ entry.text }}</span><time>{{ formatDisplayDatetime(entry.when) }}</time></li></ul>
			</section>
		</div>
		<WoAssignmentAddLotDialog v-model:visible="lotVisible" :process-name="values.process_name" :assignment="record.name || ''" :lots="lots" :initial-lot="lotToEdit" :uom="uom" :supplier="values.supplier" :assignment-date="values.assignment_date" @assign="assignLot" />
		<WoAssignmentWorkOrderDialog v-model:visible="workOrder.visible" :busy="busy" :bulk="workOrder.bulk" :lines="workOrder.lines" :today="today" @create="createWorkOrder" />
		<WoAssignmentCloseDialog v-model:visible="closing.visible" :busy="busy" :lines="closing.lines" @close="closeLines" />
		<DocumentConfirmationDialog :visible="Boolean(confirmation)" :title="confirmation?.title || ''" :message="confirmation?.message || ''" :confirm-label="confirmation?.label || 'Continue'" :busy="busy" severity="danger" @update:visible="!$event && (confirmation = null)" @confirm="confirmAction" />
		<DocumentErrorDialog :message="operationError" :retry-label="isStale ? 'Reload' : ''" @dismiss="operationError = ''" @retry="reload" />
		<DocumentConfirmationDialog :visible="leaveVisible" title="Discard unsaved changes?" message="Your unsaved changes will be lost." confirm-label="Discard Changes" cancel-label="Keep Editing" severity="danger" @update:visible="!$event && (leaveVisible = false)" @confirm="discardAndLeave" />
	</DepartmentPage>
</template>

<script setup>
import Button from "primevue/button"
import Message from "primevue/message"
import Skeleton from "primevue/skeleton"
import { useToast } from "primevue/usetoast"
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from "vue"
import { onBeforeRouteLeave, useRoute, useRouter } from "vue-router"
import { cancelWoAssignment, closeWoAssignmentLines, createAssignmentBulkWorkOrder, createAssignmentWorkOrder, deleteWoAssignment, getWoAssignmentDefaults, getWoAssignmentWorkspace, saveWoAssignment } from "../../../api/woAssignment.js"
import DocumentLink from "../../../components/common/DocumentLink.vue"
import DepartmentPage from "../../../components/DepartmentPage.vue"
import DateField from "../../../components/common/DateField.vue"
import LinkField from "../../../components/common/LinkField.vue"
import WorkspaceLoadError from "../../../components/common/WorkspaceLoadError.vue"
import DocumentActionStrip from "../../../components/documents/DocumentActionStrip.vue"
import DocumentConfirmationDialog from "../../../components/documents/DocumentConfirmationDialog.vue"
import DocumentErrorDialog from "../../../components/documents/DocumentErrorDialog.vue"
import DocumentStatusBadge from "../../../components/documents/DocumentStatusBadge.vue"
import InlinePageNavigation from "../../../components/navigation/InlinePageNavigation.vue"
import { formatDisplayDate, formatDisplayDatetime } from "../../../utils/dateFormat.js"
import WoAssignmentAddLotDialog from "./WoAssignmentAddLotDialog.vue"
import WoAssignmentCloseDialog from "./WoAssignmentCloseDialog.vue"
import WoAssignmentWorkOrderDialog from "./WoAssignmentWorkOrderDialog.vue"
import { assignmentActions, cellSummary, isClosable, formatQuantity, formatRate, STATUS_TONES, WO_ASSIGNMENT_DOCTYPE, WO_ASSIGNMENT_ROUTES as routes } from "./woAssignmentViews.js"

const props = defineProps({ assignmentId: { type: String, default: "" } })
const route = useRoute()
const router = useRouter()
const toast = useToast()
const loading = ref(true)
const busy = ref(false)
const loadError = ref("")
const pageError = ref("")
const operationError = ref("")
const isStale = ref(false)
const record = reactive({})
const permissions = ref({})
const canClose = ref(false)
const activity = ref([])
const values = reactive({ process_name: "", supplier: "", assignment_date: "" })
const lots = ref([])
const fabrics = ref({})
const baseline = ref("")
const today = ref("")
const lotVisible = ref(false)
const lotToEdit = ref("")
const workOrder = reactive({ visible: false, bulk: false, lines: [] })
const closing = reactive({ visible: false, lines: [] })
const confirmation = ref(null)
const leaveVisible = ref(false)
let pendingRoute = null
let isLeaveAllowed = false
let loadSequence = 0

const name = computed(() => props.assignmentId || String(route.params.assignmentId || ""))
const editable = computed(() => !record.name || (Number(record.docstatus) === 0 && Boolean(permissions.value.can_write)))
const uom = computed(() => record.uom || (lots.value.length && fabrics.value[lots.value[0].lot]?.[0]?.uom) || "")
const isSubmitted = computed(() => Number(record.docstatus) === 1)
const lotNames = computed(() => [...new Set(lots.value.map((line) => line.lot))])
const openLines = computed(() => lots.value.filter((line) => line.line_status === "Open"))
const total = computed(() => sum(lots.value))
const signature = () => JSON.stringify([values, lots.value.map((line) => [line.lot, line.item, line.rate ?? null, line.cells.map((cell) => [cell.key, Number(cell.quantity)])])])
const dirty = computed(() => signature() !== baseline.value)
const actions = computed(() => assignmentActions({ record, permissions: permissions.value, lots: lots.value, can_close: canClose.value }, {
	busy: busy.value, dirty: dirty.value, save: () => save(0), saveSubmit: () => save(1),
	remove: () => { confirmation.value = { action: "delete", title: "Delete Work Order Assignment", message: `Delete draft ${record.name}?`, label: "Delete" } },
	cancel: () => { confirmation.value = { action: "cancel", title: "Cancel Work Order Assignment", message: `Cancel ${record.name}? Its cells become free again.`, label: "Cancel Assignment" } },
	createWorkOrder: (line) => openWorkOrder([line], false),
	createBulk: () => openWorkOrder(openLines.value, true),
	close: (lines) => openClose(lines),
}))

const sum = (lines) => lines.reduce((total, line) => total + (Number(line.quantity) || 0), 0)
const linesOf = (lot) => lots.value.filter((line) => line.lot === lot)
const fabricOf = (line) => fabrics.value[line.lot]?.find((fabric) => fabric.item === line.item) || null

watch(name, (current) => { if (!current || current !== record.name) load() }, { immediate: true })
onMounted(() => window.addEventListener("beforeunload", beforeUnload))
onBeforeUnmount(() => window.removeEventListener("beforeunload", beforeUnload))
onBeforeRouteLeave((to) => {
	if (isLeaveAllowed || !dirty.value || !editable.value) return true
	pendingRoute = to
	leaveVisible.value = true
	return false
})

async function load() {
	const sequence = ++loadSequence
	loading.value = true; loadError.value = ""; pageError.value = ""
	try {
		const defaults = await getWoAssignmentDefaults().catch(() => ({}))
		today.value = defaults.assignment_date || ""
		if (name.value) {
			const workspace = await getWoAssignmentWorkspace(name.value)
			if (sequence === loadSequence) applyWorkspace(workspace)
		} else if (sequence === loadSequence) {
			Object.keys(record).forEach((key) => delete record[key])
			Object.assign(record, { name: "", docstatus: 0, status: "Draft" })
			permissions.value = defaults.permissions || {}
			Object.assign(values, { process_name: "", supplier: "", assignment_date: defaults.assignment_date || "" })
			lots.value = []; fabrics.value = {}; activity.value = []; canClose.value = false
			baseline.value = signature()
		}
	} catch (reason) { if (sequence === loadSequence) loadError.value = reason.message }
	finally { if (sequence === loadSequence) loading.value = false }
}
function applyWorkspace(workspace) {
	Object.assign(record, workspace.record)
	permissions.value = workspace.permissions || {}
	canClose.value = Boolean(workspace.can_close)
	activity.value = workspace.activity || []
	lots.value = workspace.lots || []
	Object.assign(values, { process_name: record.process_name || "", supplier: record.supplier || "", assignment_date: record.assignment_date || "" })
	baseline.value = signature()
}
function reload() { operationError.value = ""; isStale.value = false; load() }
function showError(reason) {
	isStale.value = reason.exc_type === "TimestampMismatchError" || /changed after you opened|Reload the record/.test(reason.message || "")
	operationError.value = reason.message
}
function changeProcess(process) {
	if (process === values.process_name) return
	values.process_name = process || ""
	lots.value = []; fabrics.value = {}
}
function openLot(lot) { lotToEdit.value = lot; lotVisible.value = true }
function assignLot({ lot, lotItem, rows, fabrics: lotFabrics }) {
	const at = lots.value.findIndex((line) => line.lot === lot)
	const kept = lots.value.filter((line) => line.lot !== lot)
	kept.splice(at < 0 ? kept.length : at, 0, ...rows.map((row) => ({ ...row, lot_item: lotItem, line_status: "Open" })))
	lots.value = kept
	fabrics.value = { ...fabrics.value, [lot]: lotFabrics }
	if (rows.length) toast.add({ severity: "success", summary: `${lot} assigned to ${values.supplier || "the supplier"}`, life: 2500 })
}
function removeLot(lot) { lots.value = lots.value.filter((line) => line.lot !== lot) }
async function save(submit) {
	if (!values.process_name || !values.supplier) { pageError.value = "Select Process and Supplier."; return }
	if (!lots.value.length) { pageError.value = "Add at least one Lot."; return }
	busy.value = true; pageError.value = ""
	try {
		const payload = { ...values, lots: lots.value.map(({ lot, item, production_detail, rate, cells }) => ({ lot, item, production_detail, rate, cells })) }
		const saved = await saveWoAssignment(payload, record.name || null, record.modified || null, submit)
		applyWorkspace(saved)
		if (route.name === routes.new) { isLeaveAllowed = true; await router.replace({ name: routes.view, params: { assignmentId: saved.record.name } }); isLeaveAllowed = false }
		toast.add({ severity: "success", summary: submit ? `${saved.record.name} submitted · ${saved.lots.length} lot(s) Open` : "Saved", life: 3000 })
	} catch (reason) { showError(reason) }
	finally { busy.value = false }
}
function openWorkOrder(lines, bulk) { Object.assign(workOrder, { visible: true, bulk, lines }) }
async function createWorkOrder(details) {
	busy.value = true
	try {
		const result = workOrder.bulk
			? await createAssignmentBulkWorkOrder(record.name, details)
			: await createAssignmentWorkOrder(record.name, workOrder.lines[0].name, details)
		workOrder.visible = false
		applyWorkspace(result)
		toast.add({ severity: "success", summary: `${result.created} opened as Draft`, life: 3000 })
		await router.push(workOrder.bulk ? routes.bulkWorkOrderPath(result.created) : routes.workOrderPath(result.created))
	} catch (reason) { showError(reason) }
	finally { busy.value = false }
}
function openClose(lines) { Object.assign(closing, { visible: true, lines }) }
async function closeLines(reason) {
	busy.value = true
	try {
		applyWorkspace(await closeWoAssignmentLines(record.name, closing.lines.map((line) => line.name), reason))
		closing.visible = false
		toast.add({ severity: "success", summary: "Closed", life: 2500 })
	} catch (reason) { closing.visible = false; showError(reason) }
	finally { busy.value = false }
}
async function confirmAction() {
	const action = confirmation.value?.action
	if (!action || busy.value) return
	busy.value = true
	try {
		if (action === "delete") { await deleteWoAssignment(record.name, record.modified); confirmation.value = null; isLeaveAllowed = true; await router.push(routes.listPath); return }
		applyWorkspace(await cancelWoAssignment(record.name, record.modified))
		confirmation.value = null
		toast.add({ severity: "success", summary: "Cancelled", life: 2500 })
	} catch (reason) { confirmation.value = null; showError(reason) }
	finally { busy.value = false }
}
function beforeUnload(event) { if (!dirty.value || !editable.value) return; event.preventDefault(); event.returnValue = "" }
async function discardAndLeave() { const to = pendingRoute; leaveVisible.value = false; pendingRoute = null; baseline.value = signature(); if (to) await router.push(to) }
</script>

<style scoped>
.woa-page { display: grid; gap: var(--erp-space-3); min-width: 0; padding-bottom: var(--erp-space-3); }
.woa-page__loading { display: grid; gap: 12px; }
.woa-page__head { display: flex; align-items: center; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.woa-page__identity { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; min-width: 0; }
.woa-page__identity h1 { margin: 0; }
.woa-unsaved { padding: 2px var(--erp-space-2); border-radius: var(--erp-control-radius); background: var(--erp-attention-soft); color: var(--erp-attention); font-size: var(--erp-font-size-caption); font-weight: 600; }
.woa-card { display: grid; gap: 12px; padding: 18px; border: 1px solid var(--erp-border); border-radius: var(--erp-panel-radius); background: var(--erp-surface); min-width: 0; }
.woa-card h2 { margin: 0; font-size: 16px; }
.woa-card__head { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.woa-card__action { margin-left: auto; }
.woa-fields { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 16px; }
.woa-facts { display: flex; flex-wrap: wrap; gap: 8px 24px; color: var(--erp-text-muted); }
.woa-facts b { color: var(--erp-text); font-weight: 600; }
.woa-muted { color: var(--erp-text-muted); }
.woa-empty { padding: 24px; text-align: center; color: var(--erp-text-muted); border: 1px dashed var(--erp-border); border-radius: var(--erp-panel-radius); }
.woa-lot { display: grid; gap: 10px; padding: 12px 14px; border: 1px solid var(--erp-border); border-radius: var(--erp-panel-radius); background: var(--erp-surface-soft, var(--erp-surface)); }
.woa-lot__head { display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap; }
.woa-lot__qty { margin-left: auto; font-weight: 600; font-variant-numeric: tabular-nums; }
.woa-lot__actions, .woa-fabric__actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.woa-fabric { display: grid; gap: 6px; padding-top: 8px; border-top: 1px solid var(--erp-border-subtle, var(--erp-border)); }
.woa-fabric__rate { font-size: var(--erp-font-size-caption); }
.woa-fabric__head { display: flex; align-items: center; gap: 8px; font-weight: 600; flex-wrap: wrap; }
.woa-fabric__qty { margin-left: auto; font-weight: 400; }
.woa-combos { display: grid; gap: 2px; }
.woa-combos div { display: grid; grid-template-columns: minmax(110px, 180px) minmax(0, 1fr); gap: 10px; }
.woa-timeline { margin: 0; padding: 0; list-style: none; display: grid; gap: 8px; }
.woa-timeline li { display: flex; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.woa-timeline time { color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); }
@media (max-width: 720px) {
	.woa-card { padding: 12px; }
	.woa-fields { grid-template-columns: minmax(0, 1fr); }
	.woa-combos div { grid-template-columns: minmax(0, 1fr); gap: 0; }
}
</style>
