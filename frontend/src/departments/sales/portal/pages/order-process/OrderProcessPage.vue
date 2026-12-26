<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, toRef, useTemplateRef, watch } from "vue"
import { onBeforeRouteLeave, useRouter } from "vue-router"
import CustomerName from "@/components/customer/CustomerName.vue"
import DiscountsDialog from "@/components/discounts/DiscountsDialog.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import { formatDate, formatNumber } from "@/components/list/format"
import AdditionalItemsDialog from "@/components/order-process/AdditionalItemsDialog.vue"
import CreditWarningDialog from "@/components/order-process/CreditWarningDialog.vue"
import CustomerAddressDialog from "@/components/order-process/CustomerAddressDialog.vue"
import NamingSeriesDialog from "@/components/order-process/NamingSeriesDialog.vue"
import OrderProcessItemsTable from "@/components/order-process/OrderProcessItemsTable.vue"
import PackingItemsEditor from "@/components/order-process/PackingItemsEditor.vue"
import PackingSlipHeaderForm from "@/components/order-process/PackingSlipHeaderForm.vue"
import PackingSlipPreview from "@/components/order-process/PackingSlipPreview.vue"
import StandingInstructions from "@/components/order-process/StandingInstructions.vue"
import TransportSuggestionsDialog from "@/components/order-process/TransportSuggestionsDialog.vue"
import * as api from "@/components/order-process/api"
import {
	calculateCartonAssignments,
	cloneItem,
	getTotalBoxes,
	groupItemsByCustomer,
	groupItemsByOrder,
	initializePackedItem,
	itemKey,
	loadPackingProducts,
	makePackingSlipRequest,
	matchesQuery,
	setDeliverTo,
	toAdditionalItems,
	validateForm,
} from "@/components/order-process/process"
import { getCreditStep } from "@/components/order-process/credit"
import { useTransportSuggestions } from "@/components/order-process/transport"
import { getOrderProduct, setOrderPicklist } from "@/api/orders"
import { getRecommendationPrefill } from "@/api/recommendations"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { useBootStore } from "@/stores/boot"
import { useRecommendationsStore } from "@/stores/recommendations"
import { useToastStore } from "@/stores/toast"

/** Fusion OrderProcessView (packing phase): pick-listed lines into one submitted Packing Slip. */
const PAGE_SIZE = 20
const router = useRouter()
const toast = useToastStore()
const boot = useBootStore()
const recommendations = useRecommendationsStore()
const searchInput = useTemplateRef("searchInput")
const instructionsRef = useTemplateRef("instructions")
const sentinel = useTemplateRef("sentinel")

const isLoading = ref(true)
const isBusy = ref(false)
const customerGroups = ref([])
const sizeTypes = ref({})
const visibleCount = ref(PAGE_SIZE)
const search = ref("")
const query = ref("")
const activeItems = ref([])
const packedItems = ref([])
const originalQuantities = ref({})
const originalMultipliers = ref({})
const customerMeta = ref(null)
const isClearOpen = ref(false)
const isPreviewOpen = ref(false)
const previewDate = ref(new Date())
const isAdditionalOpen = ref(false)
const isAddressOpen = ref(false)
const addressTitle = ref("")
const isAddressSaving = ref(false)
const warehouseStock = ref({})
const isStockLoading = ref(false)
const allowNavigation = ref(false)
const isNamingOpen = ref(false)
const namingOptions = ref([])
const isDiscountOpen = ref(false)
const isDiscountLoading = ref(false)
const discountPrefill = ref({})
const creditPermission = ref(null)
const isCreditOpen = ref(false)
const isCreditLoading = ref(false)
let searchTimer = null
let observer = null

const form = reactive(newForm())

function newForm() {
	return {
		customer: "",
		salesPartner: "",
		standingInstructions: "",
		standingInstructionsDisplay: false,
		instructionRead: false,
		address: "",
		deliverTo: "",
		priceList: "",
		transport: "",
		dispatchLocation: "",
		packingTeam: "",
		comments: "",
		disableCarton: false,
		schemes: [],
		transportAcknowledge: false,
		finalizedDiscounts: null,
		customNamingSeries: null,
	}
}

const transportSuggestions = useTransportSuggestions({
	load: api.getTransportSuggestions,
	address: toRef(form, "address"),
	transport: toRef(form, "transport"),
	toast,
})

const inPacking = computed(() => Boolean(form.customer))
const isGuarded = computed(() => inPacking.value && !allowNavigation.value)
const filteredGroups = computed(() =>
	customerGroups.value.flatMap((group) => {
		const { customer, customerName, salesPartner, city } = group
		if (!query.value || matchesQuery({ customer, customerName, salesPartner, city }, query.value)) return [group]
		const items = group.items.filter((item) => matchesQuery(item, query.value))
		return items.length ? [{ ...group, items }] : []
	}),
)
const visibleGroups = computed(() => filteredGroups.value.slice(0, visibleCount.value))
const filteredOrders = computed(() =>
	groupItemsByOrder(activeItems.value).flatMap((order) => {
		const { items, ...header } = order
		if (!query.value || matchesQuery(header, query.value)) return [order]
		const matched = items.filter((item) => matchesQuery(item, query.value))
		return matched.length ? [{ ...order, items: matched }] : []
	}),
)
const filteredPacked = computed(() => (query.value ? packedItems.value.filter((item) => matchesQuery(item, query.value)) : packedItems.value))
const packedKeys = computed(() => new Set(packedItems.value.map(itemKey)))
const packedBoxes = computed(() => packedItems.value.reduce((total, item) => total + getTotalBoxes(item) * Number(item.multiplier || 1), 0))

watch(search, (value) => {
	clearTimeout(searchTimer)
	if (!value) query.value = ""
	else searchTimer = setTimeout(() => (query.value = value), 250)
})
watch(query, () => (visibleCount.value = PAGE_SIZE))
watch(() => form.dispatchLocation, () => loadWarehouseStock())
watch(() => form.transport, () => (form.transportAcknowledge = false))

function resetPacking() {
	Object.assign(form, newForm())
	activeItems.value = []
	packedItems.value = []
	originalQuantities.value = {}
	originalMultipliers.value = {}
	customerMeta.value = null
	warehouseStock.value = {}
}

function confirmClear() {
	isClearOpen.value = false
	resetPacking()
	allowNavigation.value = false
}

function addPackedItem(item) {
	if (packedKeys.value.has(itemKey(item))) return
	search.value = ""
	const packed = initializePackedItem(item)
	packedItems.value.push(packed)
	originalQuantities.value[itemKey(packed)] = cloneItem(packed.qty ?? {})
	originalMultipliers.value[itemKey(packed)] = Number(packed.multiplier || 1)
}

function removePackedItem(item) {
	const key = itemKey(item)
	packedItems.value = packedItems.value.filter((candidate) => itemKey(candidate) !== key)
	delete originalQuantities.value[key]
	delete originalMultipliers.value[key]
}

function reorderPackedItems({ item, target }) {
	const rows = [...packedItems.value]
	const from = rows.findIndex((row) => itemKey(row) === itemKey(item))
	const to = rows.findIndex((row) => itemKey(row) === itemKey(target))
	if (from < 0 || to < 0 || from === to) return
	rows.splice(to, 0, ...rows.splice(from, 1))
	packedItems.value = rows
}

async function addAdditionalItems({ items, sizeTypes: types }) {
	search.value = ""
	sizeTypes.value = { ...sizeTypes.value, ...types }
	const created = toAdditionalItems(items, form.customer)
	await loadPackingProducts(created, getOrderProduct)
	for (const item of created) {
		packedItems.value.push(item)
		originalQuantities.value[itemKey(item)] = cloneItem(item.qty)
		originalMultipliers.value[itemKey(item)] = item.multiplier
	}
	loadWarehouseStock()
}

function setAddress(address) {
	return setDeliverTo(form, address, api.getDeliverTo)
}

function openAddressDialog(text = "") {
	addressTitle.value = text || customerMeta.value?.customerName || form.customer
	isAddressOpen.value = true
}

async function confirmAddress(address) {
	isAddressSaving.value = true
	try {
		const created = await api.createCustomerAddress(form.customer, address)
		if (!created?.name) throw new Error("The address was created without a document name.")
		isAddressOpen.value = false
		form.address = created.name
		form.deliverTo = created.deliver_to || (await api.getDeliverTo(created.name)) || ""
		toast.success("Address Created", created.name)
	} catch (error) {
		toast.error("Address Creation Failed", error?.message || "Unable to create the delivery address.")
	} finally {
		isAddressSaving.value = false
	}
}

async function openCustomer(customer, selectedKeys = new Set()) {
	isBusy.value = true
	try {
		const response = await api.getCustomerPending(customer)
		sizeTypes.value = { ...sizeTypes.value, ...response.size_types }
		activeItems.value = response.items ?? []
		await loadPackingProducts(activeItems.value, getOrderProduct)
		Object.assign(form, {
			customer,
			salesPartner: response.sales_partner || "",
			standingInstructions: response.standing_instruction || "",
			standingInstructionsDisplay: Boolean(response.standing_instruction_display),
		})
		customerMeta.value = { customerName: response.customer_name || customer, city: response.city || "" }
		for (const item of activeItems.value) if (selectedKeys.has(itemKey(item))) addPackedItem(item)
		const prefill = await api.getCustomerPrefill(customer).catch(() => ({}))
		form.priceList = prefill?.price_list || ""
		form.dispatchLocation = prefill?.dispatch_location || ""
		await setAddress(prefill?.address)
		return true
	} catch (error) {
		toast.error("Customer pending load failed", error?.message || "Unable to load pending orders.")
		return false
	} finally {
		isBusy.value = false
	}
}

async function startPacking(item) {
	if (!(await openCustomer(item.customer, new Set([itemKey(item)])))) return
	if (!packedKeys.value.has(itemKey(item))) addPackedItem(item)
}

async function unpick(item) {
	isBusy.value = true
	try {
		await setOrderPicklist(item.order, [{ rows: Object.values(item.rows), is_pick_listed: 0 }])
		customerGroups.value = customerGroups.value
			.map((group) => ({ ...group, items: group.items.filter((row) => itemKey(row) !== itemKey(item)) }))
			.filter((group) => group.items.length)
		toast.success("Item removed from picklist")
	} catch (error) {
		toast.error("Unpick failed", error?.message || "Unable to remove the item.")
	} finally {
		isBusy.value = false
	}
}

function prepareCartonAssignments() {
	if (form.disableCarton) {
		for (const item of packedItems.value) item.carton_nos = []
		return null
	}
	return calculateCartonAssignments(packedItems.value)
}

async function beginFinish() {
	if (isBusy.value) return
	isBusy.value = true
	try {
		const error = validateForm(form, packedItems.value)
		if (error) {
			toast.warn("Packing slip incomplete", error)
			if (form.standingInstructionsDisplay && !form.instructionRead) {
				await nextTick()
				instructionsRef.value?.focusAction()
			}
			return
		}
		if (form.schemes.length > 1 && !(await api.isMultipleSchemesAllowed())) return toast.warn("Only one scheme is applicable")
		const check = await api.getCustomNamingSeries([...new Set(packedItems.value.map((item) => item.product).filter(Boolean))])
		namingOptions.value = check?.options ?? []
		if (check?.has_custom_naming_series && namingOptions.value.length) {
			isNamingOpen.value = true
			return
		}
		await continueAfterNaming(null)
	} catch (finishError) {
		toast.error("Packing slip check failed", finishError?.message || "Unable to validate the packing slip.")
	} finally {
		isBusy.value = false
	}
}

/** Fusion continueAfterNaming: the customer credit check, then the transport check and discounts. */
async function continueAfterNaming(series) {
	isNamingOpen.value = false
	form.customNamingSeries = series
	isBusy.value = true
	try {
		const permission = await api.getPackingSlipCreditPermission(form.customer)
		creditPermission.value = permission
		const step = getCreditStep(permission)
		if (step === "pending") return toast.warn("Approval request pending", permission.message)
		if (step === "dialog") return (isCreditOpen.value = true)
		if (step === "blocked") {
			return toast.warn("Customer credit status blocks this packing slip", `${form.customer} is not currently permitted to create a Packing Slip.`)
		}
		await openDiscountFinalization()
	} catch (finishError) {
		toast.error("Packing slip finalization failed", finishError?.message || "Unable to validate customer credit status.")
	} finally {
		isBusy.value = false
	}
}

async function openDiscountFinalization() {
	const allowed = await api.canAllowTransport(form.address, form.transport)
	if (allowed?.block) return toast.warn("Transport not serviceable", "The selected transport does not serve this postal code.")
	form.transportAcknowledge = true
	isDiscountLoading.value = true
	isDiscountOpen.value = true
	try {
		discountPrefill.value =
			(await api.getCreationDiscounts({ customer: form.customer, address: form.address, transport: form.transport, salesPartner: form.salesPartner })) ?? {}
	} catch (prefillError) {
		isDiscountOpen.value = false
		throw prefillError
	} finally {
		isDiscountLoading.value = false
	}
}

/** Fusion confirmCreditOverride: a Sales User raises a request and stops; a manager approves once and goes on. */
async function confirmCreditOverride() {
	if (isCreditLoading.value) return
	isCreditLoading.value = true
	isBusy.value = true
	try {
		if (creditPermission.value?.requires_request) {
			const permission = await api.requestPackingSlipCreditOverride(form.customer)
			creditPermission.value = permission
			isCreditOpen.value = false
			return toast.success("Approval request raised", permission?.message || `A one-time Packing Slip approval was requested for ${form.customer}.`)
		}
		const permission = await api.confirmPackingSlipCreditOverride(form.customer)
		if (!permission?.allowed) throw new Error(`${form.customer} is still blocked for Packing Slip creation.`)
		isCreditOpen.value = false
		await openDiscountFinalization()
	} catch (error) {
		toast.error("Credit override failed", error?.message || "Unable to continue this Packing Slip.")
	} finally {
		isCreditLoading.value = false
		isBusy.value = false
	}
}

function confirmDiscounts(rows) {
	form.finalizedDiscounts = rows
	const cartonError = prepareCartonAssignments()
	if (cartonError) return toast.warn("Carton Split Failed", cartonError)
	isDiscountOpen.value = false
	previewDate.value = new Date()
	isPreviewOpen.value = true
}

async function persist() {
	isBusy.value = true
	try {
		const cartonError = prepareCartonAssignments()
		if (cartonError) return toast.warn("Carton Split Failed", cartonError)
		const { name } = await api.createPackingSlip(makePackingSlipRequest(form, packedItems.value, originalQuantities.value))
		toast.success("Packing slip created", name)
		isPreviewOpen.value = false
		allowNavigation.value = true
		const failure = await router.replace({ name: "packing-slips" })
		if (failure) allowNavigation.value = false
	} catch (error) {
		allowNavigation.value = false
		toast.error("Packing slip creation failed", error?.message || "Unable to create the packing slip.")
	} finally {
		isBusy.value = false
	}
}

function stockFor(item, label) {
	const code = item.items?.[label]
	return code ? (warehouseStock.value[code] ?? null) : null
}

async function loadWarehouseStock() {
	const warehouse = form.dispatchLocation
	warehouseStock.value = {}
	if (!warehouse) return
	const codes = [...new Set([...activeItems.value, ...packedItems.value].flatMap((item) => Object.values(item.items ?? {})))]
	isStockLoading.value = true
	try {
		const stock = await api.getWarehouseStock(warehouse, codes)
		if (form.dispatchLocation === warehouse) warehouseStock.value = stock ?? {}
	} catch (error) {
		toast.error("Warehouse Stock Failed", error?.message || "Unable to load warehouse stock.")
	} finally {
		isStockLoading.value = false
	}
}

/** Fusion OPR-66: a recommendation accepted in the queue opens its customer with the recommended lines,
 * dispatched from the first warehouse the queue was filtered to. */
async function applyAcceptedRecommendation() {
	const { acceptedCustomer: customer, warehouses } = recommendations
	if (!customer) return
	recommendations.clear()
	const prefill = await getRecommendationPrefill(customer, warehouses)
	if ((await openCustomer(customer, new Set(prefill.items.map(itemKey)))) && warehouses.length) form.dispatchLocation = warehouses[0]
}

async function loadInitial() {
	isLoading.value = true
	try {
		const response = await api.getPicklistedItems()
		sizeTypes.value = response.size_types ?? {}
		customerGroups.value = groupItemsByCustomer(response.items)
		visibleCount.value = PAGE_SIZE
		await applyAcceptedRecommendation()
	} catch (error) {
		toast.error("Order process load failed", error?.message || "Unable to load picklisted orders.")
	} finally {
		isLoading.value = false
	}
}

function onKeydown(event) {
	if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "f") return
	event.preventDefault()
	searchInput.value?.focus()
}

function preventUnload(event) {
	if (!isGuarded.value) return
	event.preventDefault()
	event.returnValue = ""
}

onBeforeRouteLeave(() => {
	if (!isGuarded.value) return true
	return window.confirm("A packing slip is in progress. Leave and discard the selected work?")
})

watch(sentinel, (element) => {
	observer?.disconnect()
	if (!element) return
	observer = new IntersectionObserver(
		([entry]) => {
			if (entry.isIntersecting) visibleCount.value = Math.min(filteredGroups.value.length, visibleCount.value + PAGE_SIZE)
		},
		{ rootMargin: "600px" },
	)
	observer.observe(element)
})

onMounted(() => {
	window.addEventListener("beforeunload", preventUnload)
	window.addEventListener("keydown", onKeydown)
	loadInitial()
})

onBeforeUnmount(() => {
	window.removeEventListener("beforeunload", preventUnload)
	window.removeEventListener("keydown", onKeydown)
	observer?.disconnect()
	clearTimeout(searchTimer)
})

const card = "rounded-md border border-outline-gray-2 bg-surface-cards"
</script>

<template>
	<!-- Fusion keeps the title and search fixed; only the order list scrolls. -->
	<section class="flex h-full min-w-0 flex-col" data-order-process>
		<div v-if="isBusy" class="fixed inset-0 z-[2000] grid place-items-center bg-surface-white/70 backdrop-blur-[2px]" role="status" aria-live="assertive">
			<div class="grid justify-items-center gap-3 rounded-lg border border-outline-gray-2 bg-surface-cards px-6 py-5 shadow-lg">
				<Spinner :size="28" class="text-accent" />
				<p class="text-base font-semibold text-ink-gray-9">Processing packing slip…</p>
			</div>
		</div>

		<PageHeader :title="inPacking ? 'New Packing Slip' : 'Order Process'" :back-label="inPacking ? 'Clear packing slip' : ''" @back="isClearOpen = true">
			<template #subtitle>
				<p v-if="inPacking" class="flex min-w-0 items-center gap-1.5 text-sm text-ink-gray-5">
					<CustomerName :customer="form.customer" :label="customerMeta?.customerName" />
					<span class="shrink-0">· {{ packedItems.length }} items selected</span>
				</p>
				<p v-else class="truncate text-sm text-ink-gray-5">{{ customerGroups.length }} customers pending</p>
			</template>
			<template v-if="inPacking" #actions>
				<span class="text-xs whitespace-nowrap text-ink-gray-5">Total: <strong class="text-ink-gray-9">{{ formatNumber(packedBoxes) }} boxes</strong></span>
				<Button variant="outline" class="border-outline-red-2 text-ink-red-4" :disabled="isBusy" @click="isClearOpen = true">Clear<span class="max-sm:hidden"> Packing Slip</span></Button>
				<Button variant="solid" :loading="isBusy" :disabled="isBusy" @click="beginFinish"><Icon name="package" :size="15" />Finish<span class="max-sm:hidden"> Packing Slip</span></Button>
			</template>
		</PageHeader>

		<div v-if="!isLoading" class="border-b border-outline-gray-1 bg-surface-cards px-3 py-2 sm:px-4">
			<div class="relative">
				<Icon name="search" :size="15" class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-gray-5" />
				<input
					ref="searchInput"
					v-model="search"
					type="search"
					class="h-control w-full rounded-sm border border-outline-gray-2 bg-surface-cards pr-2 pl-8 text-sm text-ink-gray-8 focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none max-sm:text-base"
					placeholder="Search customers, orders or items (Ctrl+F)"
					aria-label="Search order process"
				/>
			</div>
		</div>

		<div v-if="isLoading" class="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto py-3" role="status" aria-label="Loading order process">
			<div class="h-8 w-56 animate-pulse rounded-lg bg-surface-gray-2" />
			<div v-for="index in 3" :key="index" class="h-36 animate-pulse rounded-xl bg-surface-gray-2" />
		</div>

		<div v-else-if="!inPacking" class="min-h-0 flex-1 overflow-y-auto bg-surface-gray-1 p-3 sm:p-4">
			<div class="mx-auto grid w-full min-w-0 gap-3 md:w-[80vw] md:max-w-full">
				<section v-for="group in visibleGroups" :key="group.customer" :class="card" data-customer-card>
					<div class="border-b border-outline-gray-1 px-3 py-2.5">
						<CustomerName
							:customer="group.customer"
							:label="group.customerName"
							:subtitle="`${group.salesPartner || '-'} · ${group.city || '-'}`"
						/>
					</div>
					<div class="p-3">
						<OrderProcessItemsTable :items="group.items" :size-types="sizeTypes" show-order-context show-last-dispatch>
							<template #action="{ item }">
								<div class="flex flex-col items-center justify-center gap-0.5 sm:flex-row sm:gap-1">
									<button type="button" class="rounded-sm bg-surface-green-3 px-1.5 py-1 text-xs font-semibold text-ink-white disabled:opacity-50" :disabled="isBusy" @click="startPacking(item)">Add</button>
									<button type="button" class="rounded-sm px-1.5 py-1 text-xs font-semibold text-ink-red-4 hover:bg-surface-red-1 disabled:opacity-50" :disabled="isBusy" @click="unpick(item)">Remove</button>
								</div>
							</template>
						</OrderProcessItemsTable>
					</div>
				</section>
				<p v-if="visibleGroups.length < filteredGroups.length" ref="sentinel" class="py-2 text-center text-xs text-ink-gray-5">
					Scroll to load more customers · {{ visibleGroups.length }} of {{ filteredGroups.length }} shown
				</p>
				<p v-if="!filteredGroups.length" :class="card" class="p-12 text-center text-sm text-ink-gray-5" data-empty>
					{{ search ? "No customers, orders or items match your search." : "No picklisted order items found." }}
				</p>
			</div>
		</div>

		<div v-else class="min-h-0 min-w-0 flex-1 overflow-y-auto bg-surface-gray-1 p-3 sm:p-4">
			<div class="mx-auto grid w-full min-w-0 gap-3 md:w-[80vw] md:max-w-full">
				<section v-for="order in filteredOrders" :key="order.order" :class="card" data-order-panel>
					<div class="flex flex-wrap justify-between gap-2 border-b border-outline-gray-1 px-3 py-2">
						<p class="text-base text-ink-gray-8">Order Date: {{ formatDate(order.orderDate) }}</p>
						<h2 class="text-base text-ink-gray-9">
							Order: {{ order.order }} <span v-if="order.orderType">({{ order.orderType }})</span>
						</h2>
					</div>
					<div class="p-3">
						<OrderProcessItemsTable
							:items="order.items"
							:size-types="sizeTypes"
							:row-selected="(item) => item.isPickListed || packedKeys.has(itemKey(item))"
							show-last-dispatch
						>
							<template #action="{ item }">
								<Button v-if="!packedKeys.has(itemKey(item))" variant="solid" class="border-surface-green-3 bg-surface-green-3 hover:bg-surface-green-3" :disabled="isBusy" @click="addPackedItem(item)">
									<Icon name="plus" :size="13" />Add
								</Button>
								<span v-else class="text-xs font-medium text-ink-green-3">Added</span>
							</template>
						</OrderProcessItemsTable>
					</div>
					<dl class="border-t border-outline-gray-1 text-sm">
						<div class="grid grid-cols-[130px_1fr] gap-2 border-b border-outline-gray-1 px-3 py-1.5">
							<dt>Price List</dt>
							<dd>{{ order.priceList || "—" }}</dd>
						</div>
						<div class="grid grid-cols-[130px_1fr] gap-2 border-b border-outline-gray-1 px-3 py-1.5">
							<dt>Order Comments</dt>
							<dd class="whitespace-pre-wrap">{{ order.comment || "—" }}</dd>
						</div>
						<div class="grid grid-cols-[130px_1fr] gap-2 px-3 py-1.5">
							<dt>Transport</dt>
							<dd>{{ order.transport || "—" }}</dd>
						</div>
					</dl>
				</section>

				<p v-if="search && !filteredOrders.length && !filteredPacked.length" :class="card" class="p-8 text-center text-sm text-ink-gray-5">
					No orders or selected items match your search.
				</p>

				<PackingSlipHeaderForm
					v-model:deliver-to="form.deliverTo"
					v-model:price-list="form.priceList"
					section="identity"
					:address="form.address"
					:customer="form.customer"
					:price-list-editable="boot.isInternal"
					@update:address="setAddress"
					@address-create="openAddressDialog"
				/>

				<PackingItemsEditor
					:items="filteredPacked"
					:size-types="sizeTypes"
					:original-quantities="originalQuantities"
					:original-multipliers="originalMultipliers"
					:stock-provider="form.dispatchLocation ? stockFor : null"
					:stock-loading="isStockLoading"
					:disable-carton="form.disableCarton"
					@remove="removePackedItem"
					@quantity-change="({ item, key, value }) => (item.qty[key] = value)"
					@multiplier-change="({ item, value }) => (item.multiplier = value)"
					@carton-change="({ item, value }) => (item.carton = value)"
					@split-change="({ item, value }) => (item.split = value)"
					@reorder="reorderPackedItems"
				/>
				<div class="-mt-1 flex justify-start">
					<Button variant="solid" class="border-surface-green-3 bg-surface-green-3 hover:bg-surface-green-3" @click="isAdditionalOpen = true">
						<Icon name="plus" :size="14" />Add Additional Order Items
					</Button>
				</div>

				<PackingSlipHeaderForm
					v-model:transport="form.transport"
					v-model:comments="form.comments"
					v-model:disable-carton="form.disableCarton"
					v-model:schemes="form.schemes"
					v-model:dispatch-location="form.dispatchLocation"
					v-model:packing-team="form.packingTeam"
					section="logistics"
					:sales-partner="form.salesPartner"
					:suggestions-loading="transportSuggestions.isLoading.value"
					@transport-suggestions="transportSuggestions.open"
				/>

				<StandingInstructions
					v-if="form.standingInstructionsDisplay"
					ref="instructions"
					v-model:confirmed="form.instructionRead"
					:instructions="form.standingInstructions"
				/>
			</div>
		</div>

		<Dialog v-model:open="isClearOpen" title="Clear Packing Slip">
			<p class="text-sm text-ink-gray-7">Clear this packing-slip process and return to the customer list?</p>
			<template #actions>
				<Button variant="outline" @click="isClearOpen = false">Cancel</Button>
				<Button variant="danger" @click="confirmClear">Clear</Button>
			</template>
		</Dialog>

		<AdditionalItemsDialog v-model:open="isAdditionalOpen" @add="addAdditionalItems" />
		<CustomerAddressDialog v-model:open="isAddressOpen" :default-title="addressTitle" :loading="isAddressSaving" @confirm="confirmAddress" />

		<TransportSuggestionsDialog
			v-model:open="transportSuggestions.isOpen.value"
			:suggestions="transportSuggestions.suggestions.value"
			@choose="transportSuggestions.choose"
		/>
		<NamingSeriesDialog v-model:open="isNamingOpen" :options="namingOptions" @continue="continueAfterNaming" />
		<CreditWarningDialog
			v-model:open="isCreditOpen"
			:permission="creditPermission"
			:customer="form.customer"
			:loading="isCreditLoading"
			@confirm="confirmCreditOverride"
		/>
		<DiscountsDialog
			v-model:open="isDiscountOpen"
			title="Finalize Discounts"
			add-label="Add"
			confirm-label="Confirm"
			percent-label="%"
			:loading="isDiscountLoading"
			:rows="discountPrefill.default_discounts ?? []"
			:apply-freight-charges="Boolean(discountPrefill.apply_freight_charges)"
			:require-freight="Boolean(discountPrefill.freight_required)"
			:suggested-per-carton="Number(discountPrefill.suggested_per_carton || 0)"
			@confirm="confirmDiscounts"
		/>

		<Dialog v-model:open="isPreviewOpen" title="Packing Slip Preview" size="xl">
			<PackingSlipPreview
				:form="form"
				:items="packedItems"
				:size-types="sizeTypes"
				:customer-name="customerMeta?.customerName || form.customer"
				:total-boxes="packedBoxes"
				:preview-date="previewDate"
			/>
			<template #footer>
				<Button variant="outline" @click="isPreviewOpen = false">Back</Button>
				<Button variant="solid" :loading="isBusy" :disabled="isBusy" @click="persist">Create Packing Slip</Button>
			</template>
		</Dialog>
	</section>
</template>
