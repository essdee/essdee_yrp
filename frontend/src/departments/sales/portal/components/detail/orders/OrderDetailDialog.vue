<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue"
import { useRouter } from "vue-router"
import { getTimeline } from "@/api/common"
import { approveDraftOrder, closeDraftOrder, createOrderCloseRequest, getOrder, setOrderPicklist, updateOrderComment } from "@/api/orders"
import CustomerSummaryCard from "@/components/customer/CustomerSummaryCard.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { can } from "@/permissions"
import { acquireSocket, releaseSocket } from "@/realtime/socket"
import { useBootStore } from "@/stores/boot"
import { useToastStore } from "@/stores/toast"
import DocumentAudit from "../DocumentAudit.vue"
import DocumentTimeline from "../DocumentTimeline.vue"
import FieldGrid from "../FieldGrid.vue"
import InfoGrid from "../InfoGrid.vue"
import OrderCancelLogDialog from "@/components/orders/OrderCancelLogDialog.vue"
import OrderCloseRequestDialog from "@/components/orders/OrderCloseRequestDialog.vue"
import ItemSizeGridSection from "../grid/ItemSizeGridSection.vue"
import { getGridRows } from "../grid/grid"
import { canActOnDraft, canCloseLines, canPicklist, getEditActions, getOrderFields, getOrderInfo, hasOriginal, orderSection } from "./order"

const DOCTYPE = "YRP Sales Order"

const emit = defineEmits(["changed"])

const { name, isOpen, close } = useRouteDocument()
const router = useRouter()
const toast = useToastStore()
const boot = useBootStore()
const isSubmitting = ref(false)
const isCommentOpen = ref(false)
const commentDraft = ref("")
const isCommentSaving = ref(false)
const pickedKeys = ref([])
const isPicklistSaving = ref(false)
const isCloseOpen = ref(false)
const isCancelLogOpen = ref(false)
const isCloseDraftOpen = ref(false)
const closeReason = ref("")

const { data, isLoading, error, load, isLoadedFor } = useDetailLoader(getOrder, "Failed to load order")
let timeline = null
const activity = useDetailLoader(() => timeline, "Unable to load document activity.")
const showActivity = computed(() => boot.isInternal)
const doc = data
const grid = computed(() => data.value?.grid ?? { size_types: {}, groups: [] })
const fields = computed(() => getOrderFields(doc.value, { groups: grid.value.groups }))
const editActions = computed(() => (doc.value ? getEditActions(doc.value, can) : { edit: false, comment: false }))
const pendingGroups = computed(() => getGridRows(grid.value.groups, "pending").map((row) => row.group))
const canMakePicklist = computed(() => Boolean(doc.value) && canPicklist(doc.value, pendingGroups.value, can))
const canClose = computed(() => Boolean(doc.value) && canCloseLines(doc.value, pendingGroups.value, can))
const canSelectPending = computed(() => canMakePicklist.value || canClose.value)
const selectedGroups = computed(() => pendingGroups.value.filter((group) => pickedKeys.value.includes(group.key)))
const ratioColumns = [{ key: "multiplier", label: "Mult." }, { key: "full_total", label: "Total Boxes" }]
const lastDispatchColumns = [{ key: "last_dispatch", label: "Last Dispatch" }]
const dispatchColumns = [...ratioColumns, { key: "dispatch_detail", label: "Dispatch Detail", type: "text", width: 220 }]
const sectionGrid = (set) => orderSection(grid.value, set)
const hasCancelled = computed(() => getGridRows(grid.value.groups, "cancelled").length > 0)
const canApprove = computed(() => Boolean(doc.value) && canActOnDraft(doc.value, "components.orderActions.approveDraft", can))
const canCloseDraft = computed(() => Boolean(doc.value) && canActOnDraft(doc.value, "components.orderActions.closeDraft", can))

/** Activity is requested with the order, but shows (or toasts) only for an order that loaded, so a missing
 * order shows one toast, not two. */
async function loadOrder(orderName, options) {
	const request = showActivity.value ? getTimeline(DOCTYPE, orderName) : null
	request?.catch(() => {})
	timeline = request
	await load(orderName, options)
	if (request && request === timeline && isLoadedFor(orderName)) activity.load(orderName, options)
}

watch(data, () => {
	pickedKeys.value = pendingGroups.value.filter((group) => group.pick_listed).map((group) => group.key)
})

function togglePicklist(group) {
	if (!canSelectPending.value) return
	const keys = new Set(pickedKeys.value)
	if (keys.has(group.key)) keys.delete(group.key)
	else keys.add(group.key)
	pickedKeys.value = [...keys]
}

async function savePicklist() {
	if (!canMakePicklist.value || isPicklistSaving.value) return
	isPicklistSaving.value = true
	try {
		const lines = pendingGroups.value.map((group) => ({ rows: Object.values(group.cell_rows ?? group.rows).flat(), is_pick_listed: pickedKeys.value.includes(group.key) ? 1 : 0 }))
		await setOrderPicklist(doc.value.name, lines)
		toast.success("Picklist updated", `${doc.value.name} picklist selections were saved.`)
		await loadOrder(name.value, { refresh: true })
	} catch (error) {
		toast.error("Picklist failed", error?.message || "Unable to update the order picklist")
	} finally {
		isPicklistSaving.value = false
	}
}

const closeBoxes = computed(() => getGridRows(selectedGroups.value, "pending_base").reduce((sum, row) => sum + row.total, 0))

function sendLineClose(reason, comments) {
	const rows = selectedGroups.value.flatMap((group) => Object.values(group.cell_rows ?? group.rows).flat())
	return createOrderCloseRequest(doc.value.name, rows, reason, comments)
}

function openLineClose() {
	if (!selectedGroups.value.length) return toast.warn("Select items", "Select one or more pending lines to close.")
	isCloseOpen.value = true
}

async function afterLinesClosed() {
	emit("changed")
	await loadOrder(name.value, { refresh: true })
}

async function editOrder() {
	try {
		await router.push({ name: "order-edit", params: { name: doc.value.name } })
	} catch (error) {
		toast.error("Edit order failed", error?.message || "Unable to open the order editor")
	}
}

function openCommentEditor() {
	commentDraft.value = doc.value.comments || ""
	isCommentOpen.value = true
}

async function saveComment() {
	if (isCommentSaving.value) return
	isCommentSaving.value = true
	try {
		await updateOrderComment(doc.value.name, commentDraft.value)
		isCommentOpen.value = false
		toast.success("Order comment updated", `${doc.value.name} was updated.`)
		emit("changed")
		await loadOrder(name.value, { refresh: true })
	} catch (error) {
		toast.error("Comment update failed", error?.message || "Unable to update the order comment")
	} finally {
		isCommentSaving.value = false
	}
}

async function approveDraft() {
	if (!canApprove.value || isSubmitting.value) return
	isSubmitting.value = true
	try {
		await approveDraftOrder(doc.value.name, doc.value.modified)
		toast.success("Order approved", "The draft order was moved to Fresh.")
		emit("changed")
		close()
	} catch (error) {
		toast.error("Approval failed", error?.message || "Unable to approve the order")
	} finally {
		isSubmitting.value = false
	}
}

async function closeDraft() {
	if (!canCloseDraft.value || isSubmitting.value) return
	const reason = closeReason.value.trim()
	if (!reason) return toast.warn("Reason required", "Enter a reason before closing this draft.")
	isSubmitting.value = true
	try {
		await closeDraftOrder(doc.value.name, reason)
		isCloseDraftOpen.value = false
		closeReason.value = ""
		toast.success("Order closed", "The draft order was closed.")
		emit("changed")
		close()
	} catch (error) {
		toast.error("Close failed", error?.message || "Unable to close the order")
	} finally {
		isSubmitting.value = false
	}
}

watch(name, (value) => value && loadOrder(value), { immediate: true })

const socket = acquireSocket(boot.socket)
let hasConnected = socket.connected
let subscribedOrder = ""
function subscribe() {
	socket.emit("doctype_subscribe", "YRP Delivery Note")
	subscribedOrder = name.value
	if (subscribedOrder) socket.emit("doc_subscribe", DOCTYPE, subscribedOrder)
}
function refreshDispatch() {
	if (isOpen.value && name.value) loadOrder(name.value, { refresh: true })
}
function onConnect() {
	subscribe()
	if (hasConnected) refreshDispatch()
	hasConnected = true
}
function onDocumentChange(event) {
	if ((event?.doctype === DOCTYPE && event.name === name.value) || event?.doctype === "YRP Delivery Note") refreshDispatch()
}
socket.on("connect", onConnect)
socket.on("doc_update", onDocumentChange)
socket.on("list_update", onDocumentChange)
watch(name, (value) => {
	if (!socket.connected) return
	if (subscribedOrder) socket.emit("doc_unsubscribe", DOCTYPE, subscribedOrder)
	subscribedOrder = ""
	if (value) subscribe()
}, { immediate: true })
onBeforeUnmount(() => {
	socket.emit("doctype_unsubscribe", "YRP Delivery Note")
	if (subscribedOrder) socket.emit("doc_unsubscribe", DOCTYPE, subscribedOrder)
	socket.off("connect", onConnect)
	socket.off("doc_update", onDocumentChange)
	socket.off("list_update", onDocumentChange)
	releaseSocket()
})
</script>

<template>
	<Dialog v-model:open="isOpen" title="Order Details" size="xl">
		<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
			<div class="h-[72px] rounded-lg bg-surface-gray-2" />
			<div class="h-[240px] rounded-lg bg-surface-gray-2" />
		</div>

		<p v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
			{{ error }}
		</p>

		<div v-else-if="doc" class="flex flex-col gap-4">
			<FieldGrid :fields="fields" />
			<CustomerSummaryCard v-if="doc.customer" :customer="doc.customer" />
			<InfoGrid title="Additional Information" :entries="getOrderInfo(doc)" />
			<ItemSizeGridSection
				title="Pending Item Details"
				:grid="sectionGrid('pending')"
				quantity-prefix=""
				:header-types="Object.keys(grid.size_types)"
				total-key="full_total"
				:trailing-columns="ratioColumns"
				:extra-columns="lastDispatchColumns"
				:clickable="canSelectPending"
				:selected-keys="pickedKeys"
				compact
				@row-click="togglePicklist"
			>
				<template #extra="{ group }"><span class="block break-words">{{ group.last_dispatch || '—' }}</span></template>
			</ItemSizeGridSection>
			<ItemSizeGridSection
				v-if="hasOriginal(doc)"
				title="Original Item Details"
				:grid="sectionGrid('original')"
				quantity-prefix=""
				:header-types="Object.keys(grid.size_types)"
				total-key="full_total"
				:trailing-columns="dispatchColumns"
				:extra-columns="lastDispatchColumns"
				:open="!pendingGroups.length"
				collapsible
				compact
			>
				<template #extra="{ group }"><span class="block break-words">{{ group.last_dispatch || '—' }}</span></template>
			</ItemSizeGridSection>
			<ItemSizeGridSection
				v-if="hasCancelled"
				title="Cancelled Item Details"
				:grid="sectionGrid('cancelled')"
				quantity-prefix=""
				:header-types="Object.keys(grid.size_types)"
				total-key="full_total"
				:trailing-columns="dispatchColumns"
				collapsible
				compact
			/>
			<div v-if="doc.comments || (boot.isInternal && doc.internal_comment)" class="grid gap-3 md:grid-cols-2" data-order-comments>
				<div v-if="doc.comments" class="rounded-md border border-outline-gray-2 p-3">
					<p class="text-xs font-medium text-ink-gray-5">Comments</p>
					<p class="mt-1 text-sm whitespace-pre-wrap text-ink-gray-8">{{ doc.comments }}</p>
				</div>
				<div v-if="boot.isInternal && doc.internal_comment" class="rounded-md border border-outline-gray-2 p-3">
					<p class="text-xs font-medium text-ink-gray-5">Internal Comment</p>
					<p class="mt-1 text-sm whitespace-pre-wrap text-ink-gray-8">{{ doc.internal_comment }}</p>
				</div>
			</div>
			<DocumentAudit :doc="doc" :user-info="doc.user_info" />
			<!-- Fusion's order DTO exposes created_at for the audit, not a timeline creation event. -->
			<DocumentTimeline
				v-if="showActivity"
				:doc="{ ...doc, creation: null }"
				:docinfo="activity.data.value ?? {}"
				:loading="activity.isLoading.value || activity.isRefreshing.value"
				@refresh="activity.load(name, { refresh: true })"
			/>
		</div>

		<template #footer>
			<Button v-if="isLoadedFor(name) && canClose" variant="danger-outline" :disabled="!selectedGroups.length" @click="openLineClose">
				Close Selected Items
			</Button>
			<Button v-if="isLoadedFor(name) && canMakePicklist" variant="solid" :loading="isPicklistSaving" @click="savePicklist">Make Picklist</Button>
			<Button v-if="isLoadedFor(name) && editActions.edit" variant="outline" @click="editOrder">Edit Order</Button>
			<Button v-if="isLoadedFor(name) && editActions.comment" variant="outline" @click="openCommentEditor">Edit Comment</Button>
			<Button v-if="isLoadedFor(name) && canApprove" variant="solid" :loading="isSubmitting" @click="approveDraft">Proceed Order</Button>
			<Button v-if="isLoadedFor(name) && canCloseDraft" variant="danger-outline" :disabled="isSubmitting" @click="isCloseDraftOpen = true">
				Close Order
			</Button>
			<Button v-if="isLoadedFor(name) && hasCancelled" variant="outline" @click="isCancelLogOpen = true">View Cancel Log</Button>
			<Button variant="outline" @click="close">Close</Button>
		</template>
	</Dialog>

	<OrderCloseRequestDialog
		v-if="doc"
		v-model:open="isCloseOpen"
		:line-count="selectedGroups.length"
		:total-boxes="closeBoxes"
		:send="sendLineClose"
		@closed="afterLinesClosed"
	/>
	<OrderCancelLogDialog v-if="doc && isCancelLogOpen" v-model:open="isCancelLogOpen" :order="doc.name" />

	<Dialog v-model:open="isCloseDraftOpen" title="Close Draft Order">
		<p class="mb-3 text-sm text-ink-gray-6">Enter the reason for closing this draft order. This action cannot be undone.</p>
		<Textarea v-model="closeReason" rows="4" placeholder="Reason" aria-label="Reason" />
		<template #actions>
			<Button variant="outline" @click="isCloseDraftOpen = false">Cancel</Button>
			<Button variant="danger" :loading="isSubmitting" @click="closeDraft">Confirm Close</Button>
		</template>
	</Dialog>

	<Dialog v-model:open="isCommentOpen" title="Edit Order Comment">
		<p class="mb-3 text-sm text-ink-gray-6">You can update only this order comment. Other order details remain unchanged.</p>
		<Textarea v-model="commentDraft" rows="6" maxlength="10000" placeholder="Order comment" aria-label="Order comment" />
		<template #actions>
			<Button variant="outline" @click="isCommentOpen = false">Cancel</Button>
			<Button variant="solid" :loading="isCommentSaving" @click="saveComment">Save Comment</Button>
		</template>
	</Dialog>
</template>
