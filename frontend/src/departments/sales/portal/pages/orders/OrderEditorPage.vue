<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, useTemplateRef, watch } from "vue"
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from "vue-router"
import CustomerName from "@/components/customer/CustomerName.vue"
import CustomerSummaryCard from "@/components/customer/CustomerSummaryCard.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import { formatCurrency, formatDate, formatDatetime } from "@/components/list/format"
import OrderCommitmentDialog from "@/components/orders/OrderCommitmentDialog.vue"
import OrderItemsEditor from "@/components/orders/OrderItemsEditor.vue"
import RetailLocationPanel from "@/components/orders/RetailLocationPanel.vue"
import * as api from "@/api/orders"
import {
	ORDER_TYPES,
	canEditItems as getCanEditItems,
	canEditOrder,
	clearRetailLocation,
	fromOrder,
	getHeaderMode,
	newOrderForm,
	toPayload,
	validateOrder,
} from "@/components/orders/editor"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { can } from "@/permissions"
import { fromSalesRouteName } from "@/router/sales-route-names"
import { useToastStore } from "@/stores/toast"

/** Fusion OrderEditorView: new order, draft edit and the quick edit of an open submitted order. */
const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const page = useTemplateRef("page")

const form = reactive(newOrderForm())
const errors = reactive({})
const isLoading = ref(true)
const isSaving = ref(false)
const isHydrating = ref(false)
const baseline = ref("")
const confirmAction = ref(null)
const commitmentCheck = ref({})
const isCommitmentOpen = ref(false)
const comboItems = ref([])
let navigationDepth = 0
let retailSequence = 0
let comboSequence = 0
let loadSequence = 0

const isNew = computed(() => fromSalesRouteName(route.name) === "order-new")
const mode = computed(() => ({ isNew: isNew.value, isEaseEdit: fromSalesRouteName(route.name) === "order-edit" }))
const headerMode = computed(() => getHeaderMode(form, mode.value))
const canEdit = computed(() => canEditOrder(form, mode.value))
const canEditItems = computed(() => getCanEditItems(form, mode.value))
const canEditOrderType = computed(() => isNew.value || can("components.orderActions.editOrderType"))
const isDirty = computed(() => Boolean(baseline.value) && JSON.stringify(form) !== baseline.value)
const isBusy = computed(() => isLoading.value || isSaving.value)
const title = computed(() => (isNew.value ? "New Order" : form.order_name || route.params.name))
const showLocation = computed(() => form.can_view_retail_order_location && form.order_type === "Primary" && form.retail_order)
const retailFilters = computed(() => [["customer", "=", form.customer]])
const confirmations = {
	save: { title: "Confirm Order", message: "This order is subject to confirmation based on goods availability and customer payment.", label: "Continue" },
	delete: { title: "Delete Order", message: () => `Are you sure you want to delete ${form.order_name}?`, label: "Delete", danger: true },
	discard: { title: "Discard Changes", message: "Discard the changes made to this order?", label: "Continue" },
}
const confirmation = computed(() => confirmAction.value && confirmations[confirmAction.value])
const isConfirmOpen = computed({ get: () => Boolean(confirmAction.value), set: (open) => !open && (confirmAction.value = null) })

function markClean() {
	baseline.value = JSON.stringify(form)
}

async function navigate(location, { replace = false } = {}) {
	navigationDepth += 1
	try {
		return await router[replace ? "replace" : "push"](location)
	} finally {
		navigationDepth -= 1
	}
}

function preventBusyUnload(event) {
	if (!isBusy.value && !isDirty.value) return
	event.preventDefault()
	event.returnValue = ""
}

function guardNavigation() {
	if (navigationDepth > 0) return true
	if (isBusy.value) {
		toast.warn("Order operation in progress", "Wait for the current order operation to finish.")
		return false
	}
	return !isDirty.value || window.confirm("Discard the changes made to this order?")
}
onBeforeRouteLeave(guardNavigation)
onBeforeRouteUpdate((to, from) => to.name === from.name && to.params.name === from.params.name ? true : guardNavigation())

async function validate() {
	for (const key of Object.keys(errors)) delete errors[key]
	Object.assign(errors, validateOrder(form))
	const [field, message] = Object.entries(errors)[0] ?? []
	if (!field) return true
	toast.warn("Required field", message)
	await nextTick()
	const target = page.value?.querySelector(`[data-field="${field}"]`)
	target?.scrollIntoView({ behavior: "smooth", block: "center" })
	target?.querySelector("input, select, textarea, button")?.focus({ preventScroll: true })
	return false
}

async function runSaving(work, failureTitle, failureMessage) {
	isSaving.value = true
	try {
		await work()
	} catch (error) {
		toast.error(failureTitle, error?.message || failureMessage)
	} finally {
		isSaving.value = false
	}
}

/** A user who may not open an order goes back to the Orders page instead. */
const openDetail = (name) =>
	navigate(can("routePolicies.orderDetail") ? { name: "orders-detail", params: { name } } : { name: "orders" }, { replace: true })

async function saveNew() {
	if (await validate()) confirmAction.value = "save"
}

/** Fusion checkCommitmentAndCreate: a customer whose aging hits a commitment tracker needs the commitment dialog. */
function checkCommitmentAndCreate() {
	return runSaving(async () => {
		const check = (await api.preOrderCheck(form.customer)) || {}
		if (!check.commitment_required) return persistCreate()
		commitmentCheck.value = check
		isCommitmentOpen.value = true
	}, "Order pre-check failed", "Unable to validate the order.")
}

function persistCreate(commitmentData = null) {
	return runSaving(async () => {
		const { name } = await api.createOrder({ ...toPayload(form), commitment_data: commitmentData })
		toast.success("Order created successfully")
		await openDetail(name)
	}, "Order creation failed", "Unable to create the order.")
}

async function saveUpdate() {
	if (!isDirty.value) return toast.warn("No changes", "Change the order before updating.")
	if (!(await validate())) return
	await runSaving(async () => {
		await api.updateOrder(form.order_name, toPayload(form))
		toast.success("Order updated successfully")
		await loadOrder(form.order_name)
	}, "Order update failed", "Unable to update the order.")
}

async function saveEaseUpdate() {
	if (!isDirty.value) return toast.warn("No changes", "Change the order before updating.")
	if (!(await validate())) return
	await runSaving(async () => {
		await api.quickUpdateOrder(form.order_name, toPayload(form))
		toast.success("Order updated successfully")
		await openDetail(form.order_name)
	}, "Order update failed", "Unable to update the submitted order.")
}

async function submitCurrentOrder() {
	if (isDirty.value) return toast.warn("Save changes first", "The order has unsaved changes.")
	if (!(await validate())) return
	await runSaving(async () => {
		await api.submitOrder(form.order_name, toPayload(form))
		toast.success("Order submitted successfully")
		await loadOrder(form.order_name)
	}, "Order submission failed", "Unable to submit the order.")
}

function removeOrder() {
	return runSaving(async () => {
		await api.deleteOrder(form.order_name)
		toast.success("Order deleted successfully")
		await navigate({ name: "orders" }, { replace: true })
	}, "Order deletion failed", "Unable to delete the order.")
}

async function runConfirmedAction() {
	const action = confirmAction.value
	confirmAction.value = null
	if (action === "save") await checkCommitmentAndCreate()
	if (action === "delete") await removeOrder()
	if (action === "discard") await navigate({ name: "orders" })
}

async function loadRetail(field, name) {
	const sequence = ++retailSequence
	if (!name) {
		form.items = []
		if (field === "retail_order") clearRetailLocation(form)
		return
	}
	isSaving.value = true
	try {
		const data = await api.getRetailPrefill(field, name)
		if (sequence !== retailSequence || form[field] !== name) return
		form.sales_person = data.sales_person || ""
		form.items = data.items
		form.size_types = { ...form.size_types, ...data.size_types }
		if (field === "retail_order") {
			clearRetailLocation(form)
			Object.assign(form, {
				can_view_retail_order_location: Boolean(data.can_view_retail_order_location),
				retail_order_posting_date: data.retail_order_posting_date ?? null,
				retail_order_latitude: data.retail_order_latitude ?? null,
				retail_order_location_address: data.retail_order_location_address ?? null,
				retail_order_longitude: data.retail_order_longitude ?? null,
			})
		}
	} catch (error) {
		if (sequence !== retailSequence) return
		form[field] = ""
		if (field === "retail_order") toast.error("Retail order load failed", error?.message || "Unable to load the retail order.")
		else toast.error("Retail summary load failed", error?.message || "Unable to load the retail order summary.")
	} finally {
		if (sequence === retailSequence) isSaving.value = false
	}
}

/** Fusion loadCombo: a combo change empties the lines and limits Add Item to the combo's templates. */
async function loadCombo(name, { keepItems = false } = {}) {
	const sequence = ++comboSequence
	comboItems.value = []
	if (!keepItems) form.items = []
	if (!name) return
	try {
		const items = await api.getOrderComboItems(name)
		if (sequence === comboSequence) comboItems.value = items
	} catch (error) {
		if (sequence !== comboSequence) return
		form.combo = ""
		toast.error("Combo load failed", error?.message || "Unable to load combo items.")
	}
}

async function hydrate(load) {
	const sequence = ++loadSequence
	isLoading.value = true
	isHydrating.value = true
	try {
		await load(() => sequence === loadSequence)
		await nextTick()
		if (sequence === loadSequence) markClean()
	} finally {
		if (sequence === loadSequence) {
			isHydrating.value = false
			isLoading.value = false
		}
	}
}

function loadOrder(name = route.params.name) {
	return hydrate(async (isCurrent) => {
		try {
			const data = await api.getOrderEditor(name)
			if (!isCurrent()) return
			Object.assign(form, fromOrder(data, mode.value))
			if (form.combo) await loadCombo(form.combo, { keepItems: true })
		} catch (error) {
			if (!isCurrent()) return
			toast.error("Order load failed", error?.message || "Unable to load the order.")
		}
	})
}

function loadNewDefaults() {
	return hydrate(async (isCurrent) => {
		try {
			const defaults = await api.getOrderDefaults()
			if (!isCurrent()) return
			form.uom = defaults.uom || ""
			form.price_list = defaults.price_list || ""
			form.is_internal_user = Boolean(defaults.is_internal_user)
			form.can_view_retail_order_location = Boolean(defaults.can_view_retail_order_location)
		} catch (error) {
			if (!isCurrent()) return
			toast.error("Order defaults failed", error?.message || "Unable to load order defaults.")
		}
	})
}

watch(
	() => form.customer,
	async (customer, previous) => {
		if (isHydrating.value || !customer || customer === previous) return
		const defaults = await api.getCustomerDefaults(customer).catch(() => ({}))
		if (form.customer !== customer) return
		form.transport = defaults.transport || ""
		form.price_list = defaults.price_list || ""
		if (!defaults.price_list && !form.is_internal_user) {
			toast.warn("Price List not configured", "Set a default Price List for the customer Sales Partner or configure the application default.")
		}
	},
)

for (const field of ["retail_order", "retail_order_summary"]) {
	watch(
		() => form[field],
		(value, previous) => {
			if (!isHydrating.value && canEditItems.value && value !== previous) loadRetail(field, value)
		},
	)
}

watch(
	() => form.combo,
	(value, previous) => {
		if (!isHydrating.value && canEditItems.value && value !== previous) loadCombo(value)
	},
)

watch(
	() => form.is_combo_order,
	(enabled) => {
		if (enabled || isHydrating.value) return
		form.combo = ""
		comboItems.value = []
	},
)

watch(
	() => form.order_type,
	(value, previous) => {
		if (isHydrating.value || value === previous) return
		if (value !== "Primary") {
			form.retail_order = ""
			clearRetailLocation(form)
		}
		if (value !== "Secondary") form.retail_order_summary = ""
	},
)

watch(form, () => {
	for (const key of Object.keys(errors)) {
		const value = key === "items" ? form.items.length : form[key]
		if (value) delete errors[key]
	}
})

watch([() => route.name, () => route.params.name], () => {
	retailSequence += 1
	comboSequence += 1
	isHydrating.value = true
	for (const key of Object.keys(form)) delete form[key]
	Object.assign(form, newOrderForm())
	for (const key of Object.keys(errors)) delete errors[key]
	baseline.value = ""
	confirmAction.value = null
	commitmentCheck.value = {}
	isCommitmentOpen.value = false
	comboItems.value = []
	if (isNew.value) loadNewDefaults()
	else loadOrder()
}, { immediate: true })

onMounted(() => window.addEventListener("beforeunload", preventBusyUnload))
onBeforeUnmount(() => {
	loadSequence += 1
	retailSequence += 1
	comboSequence += 1
	window.removeEventListener("beforeunload", preventBusyUnload)
})

const card = "w-full min-w-0 rounded-md border border-outline-gray-2 bg-surface-cards p-3"
</script>

<template>
	<section ref="page" class="flex min-h-full flex-col" data-order-editor>
		<div v-if="isBusy" class="fixed inset-0 z-[2000] grid place-items-center bg-surface-white/80 backdrop-blur-[2px]" role="status" aria-live="assertive" aria-busy="true">
			<div class="grid justify-items-center gap-3 rounded-lg border border-outline-gray-2 bg-surface-cards px-6 py-5 shadow-lg">
				<Spinner :size="28" class="text-accent" />
				<p class="text-base font-semibold text-ink-gray-9">{{ isLoading ? "Loading order…" : "Saving order…" }}</p>
				<p class="text-sm text-ink-gray-5">Please wait. Navigation is temporarily locked.</p>
			</div>
		</div>

		<PageHeader :title="title" back-label="Back to orders" @back="router.push({ name: 'orders' })">
			<template v-if="!isNew" #subtitle>
				<p class="truncate text-xs text-ink-gray-5">
					{{ form.order_status || "Draft" }} ·
					<CustomerName v-if="form.customer" :customer="form.customer" :label="form.customer_name" />
					<template v-else>Customer not selected</template>
				</p>
			</template>
			<template v-if="!isLoading" #actions>
				<Button v-if="headerMode === 'new'" variant="solid" :loading="isSaving" @click="saveNew"><Icon name="save" :size="14" />Save</Button>
				<template v-else-if="headerMode === 'ease'">
					<Button variant="outline" @click="confirmAction = 'discard'">Discard</Button>
					<Button variant="solid" :loading="isSaving" :disabled="!isDirty" @click="saveEaseUpdate"><Icon name="save" :size="14" />Update Order</Button>
				</template>
				<template v-else-if="headerMode === 'draft'">
					<Button v-if="isDirty" variant="solid" :loading="isSaving" @click="saveUpdate"><Icon name="save" :size="14" />Update</Button>
					<template v-else>
						<Button variant="outline" class="text-ink-red-4" :disabled="isSaving" @click="confirmAction = 'delete'"><Icon name="trash" :size="14" />Delete</Button>
						<Button variant="solid" :loading="isSaving" @click="submitCurrentOrder"><Icon name="send" :size="14" />Submit</Button>
					</template>
				</template>
				<Button v-else variant="solid" @click="router.push({ name: 'order-new' })">New Order</Button>
			</template>
		</PageHeader>

		<div v-if="isLoading" class="grid flex-1 place-items-center py-16">
			<p class="text-sm text-ink-gray-5">Loading order…</p>
		</div>

		<div v-else class="flex-1 bg-surface-gray-1 p-3">
			<div class="mx-auto grid w-full max-w-7xl min-w-0 grid-cols-[minmax(0,1fr)] gap-3">
				<div class="grid w-full min-w-0 items-start gap-3 lg:grid-cols-2">
					<section :class="card" data-order-header>
						<div class="grid gap-x-3 gap-y-2.5 md:grid-cols-2">
							<div data-field="posting_date">
								<Input v-model="form.posting_date" label="Order Date" type="date" required :error="errors.posting_date" :disabled="!canEditItems" />
							</div>
							<Input v-model.number="form.order_sheet_no" label="Order Sheet No" type="number" min="0" :disabled="!canEditItems" />
							<div data-field="order_type">
								<Select
									v-model="form.order_type"
									label="Order Type"
									required
									placeholder="Select type"
									:options="ORDER_TYPES"
									:error="errors.order_type"
									:disabled="!canEdit || !canEditOrderType"
								/>
							</div>
							<div data-field="uom">
								<Input v-model="form.uom" label="UOM" required :error="errors.uom" disabled />
							</div>
						</div>

						<div class="mt-2.5 grid gap-x-3 gap-y-2.5 md:grid-cols-2">
							<div data-field="customer">
								<LinkInput v-model="form.customer" label="Customer" doctype="Customer" required :error="errors.customer" :disabled="!canEditItems" />
							</div>
							<div data-field="price_list">
								<LinkInput
									v-model="form.price_list"
									label="Price List"
									doctype="Price List"
									required
									:error="errors.price_list"
									:disabled="!canEditItems || !form.is_internal_user"
								/>
							</div>
							<LinkInput
								v-if="form.order_type === 'Primary'"
								v-model="form.retail_order"
								label="Retail Order"
								doctype="YRP Retail Order"
								query-key="primary"
								:filters="retailFilters"
								:disabled="!canEditItems"
							/>
							<LinkInput
								v-if="form.order_type === 'Secondary'"
								v-model="form.retail_order_summary"
								label="Retail Order Summary"
								doctype="YRP Retail Order Summary"
								query-key="orderable"
								:filters="retailFilters"
								:disabled="!canEditItems"
							/>
						</div>

						<div class="mt-2.5 grid gap-x-3 gap-y-2.5 md:grid-cols-2" data-order-combo>
							<label class="flex h-control items-center gap-2 self-end text-sm font-medium text-ink-gray-8">
								<input v-model="form.is_combo_order" type="checkbox" class="checkbox" :disabled="!canEditItems" />
								Combo Order
							</label>
							<div v-if="form.is_combo_order" data-field="combo">
								<LinkInput
									v-model="form.combo"
									label="Combo"
									doctype="EYP Order Combo"
									:search="api.searchOrderCombos"
									required
									:error="errors.combo"
									:disabled="!canEditItems"
								/>
							</div>
						</div>

						<div
							v-if="form.commitment_level_label || form.commitment_date || form.commitment_amount"
							class="mt-3 flex flex-wrap gap-2 border-t border-outline-gray-1 pt-3 text-xs"
							data-commitment-chips
						>
							<span v-if="form.commitment_level_label" class="rounded-sm bg-surface-blue-1 px-2 py-1 font-medium text-ink-blue-3">
								Commitment level {{ form.commitment_level_label }}
							</span>
							<span v-if="form.commitment_date" class="rounded-sm bg-surface-gray-2 px-2 py-1">Due {{ formatDate(form.commitment_date) }}</span>
							<span v-if="form.commitment_amount" class="rounded-sm bg-surface-gray-2 px-2 py-1">{{ formatCurrency(form.commitment_amount) }}</span>
						</div>

						<RetailLocationPanel
							v-if="showLocation"
							:posting-date="form.retail_order_posting_date"
							:latitude="form.retail_order_latitude"
							:address="form.retail_order_location_address"
							:longitude="form.retail_order_longitude"
						/>
					</section>

					<CustomerSummaryCard v-if="form.customer" :customer="form.customer" class="min-w-0 lg:sticky lg:top-16" />
				</div>

				<div data-field="items" class="min-w-0 rounded-lg" :class="errors.items && 'ring-2 ring-outline-red-2'">
					<OrderItemsEditor
						v-model="form.items"
						v-model:size-types="form.size_types"
						:editable="canEditItems"
						:allowed-items="comboItems"
						:uom="form.uom || 'Boxes'"
					/>
					<p v-if="errors.items" role="alert" class="mt-1 text-xs text-ink-red-4">{{ errors.items }}</p>
				</div>

				<section v-if="form.customer" :class="card" class="mx-auto max-w-3xl" data-order-delivery>
					<div class="grid gap-x-3 gap-y-2.5 md:grid-cols-2">
						<div data-field="transport">
							<LinkInput
								v-model="form.transport"
								label="Transport"
								doctype="SD Transport"
								:search="api.searchTransports"
								:clearable="false"
								required
								:error="errors.transport"
								:disabled="!canEdit"
							/>
						</div>
						<LinkInput v-model="form.sales_person" label="Sales Person" doctype="Sales Person" :clearable="false" :disabled="!canEdit" />
						<Input v-if="form.agent_projection" v-model="form.agent_projection" label="Agent Projection" disabled />
						<Textarea v-if="!canEdit && !form.transport && form.transport_1" v-model="form.transport_1" label="Transport 1" rows="2" disabled />
					</div>
					<div class="mt-2.5 grid gap-x-3 gap-y-2.5 md:grid-cols-2">
						<Textarea v-model="form.comments" label="Comments" rows="3" :disabled="!canEdit" />
						<Textarea v-if="form.is_internal_user" v-model="form.internal_comment" label="Internal Comment" rows="3" />
					</div>
				</section>

				<section v-if="!isNew && form.created_at" class="rounded-md border border-outline-gray-2 bg-surface-cards px-3 py-2" data-order-audit>
					<p class="text-xs text-ink-gray-5">
						Created {{ formatDatetime(form.created_at) }} by {{ form.created_by || "-" }} · Last modified
						{{ formatDatetime(form.last_mod) }} by {{ form.last_mod_by || "-" }}
					</p>
				</section>
			</div>
		</div>

		<OrderCommitmentDialog v-model:open="isCommitmentOpen" :check="commitmentCheck" @confirm="persistCreate" />

		<Dialog v-model:open="isConfirmOpen" :title="confirmation?.title ?? ''">
			<p class="text-sm text-ink-gray-7">
				{{ typeof confirmation?.message === "function" ? confirmation.message() : confirmation?.message }}
			</p>
			<template #actions>
				<Button variant="outline" @click="confirmAction = null">Cancel</Button>
				<Button :variant="confirmation?.danger ? 'danger' : 'solid'" :loading="isSaving" @click="runConfirmedAction">{{ confirmation?.label }}</Button>
			</template>
		</Dialog>
	</section>
</template>
