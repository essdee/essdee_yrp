<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, toRef, useTemplateRef, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import {
	canAllowTransport,
	editPackingSlip,
	getPackingSlipDiscounts,
	getPackingSlipEditor,
	getTransportSuggestions,
	isMultipleSchemesAllowed,
} from "@/api/packing-slips"
import DiscountsDialog from "@/components/discounts/DiscountsDialog.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import { formatDate, formatNumber } from "@/components/list/format"
import AdditionalItemsDialog from "@/components/order-process/AdditionalItemsDialog.vue"
import CreditWarningDialog from "@/components/order-process/CreditWarningDialog.vue"
import CustomerAddressDialog from "@/components/order-process/CustomerAddressDialog.vue"
import OrderProcessItemsTable from "@/components/order-process/OrderProcessItemsTable.vue"
import PackingItemsEditor from "@/components/order-process/PackingItemsEditor.vue"
import PackingSlipHeaderForm from "@/components/order-process/PackingSlipHeaderForm.vue"
import PackingSlipPreview from "@/components/order-process/PackingSlipPreview.vue"
import StandingInstructions from "@/components/order-process/StandingInstructions.vue"
import TransportSuggestionsDialog from "@/components/order-process/TransportSuggestionsDialog.vue"
import * as processApi from "@/components/order-process/api"
import {
	calculateCartonAssignments,
	groupItemsByOrder,
	initializePackedItem,
	itemKey,
	loadPackingProducts,
	makePackingSlipRequest,
	matchesQuery,
	toAdditionalItems,
	setDeliverTo,
} from "@/components/order-process/process"
import { getCreditStep } from "@/components/order-process/credit"
import { useTransportSuggestions } from "@/components/order-process/transport"
import { getOrderProduct } from "@/api/orders"
import { getEditorTotalBoxes, getHeaderErrors, getItemError, snapshot, toAddedItem } from "@/components/packing-slips/editor"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { useBootStore } from "@/stores/boot"
import { useToastStore } from "@/stores/toast"

/** Fusion PackingSlipEditorView: edit a slip's lines and delivery details; saving amends the slip. */
const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const boot = useBootStore()
const searchInput = useTemplateRef("searchInput")
const instructionsRef = useTemplateRef("instructions")
const formRoot = useTemplateRef("formRoot")

const name = computed(() => String(route.params.name ?? ""))
const loading = ref(true)
const saving = ref(false)
const error = ref("")
const available = ref([])
const selected = ref([])
const sizeTypes = ref({})
const addedKeys = ref(new Set())
const originalQuantities = ref({})
const originalMultipliers = ref({})
const search = ref("")
const query = ref("")
const errors = ref({})
const isPreviewOpen = ref(false)
const previewDate = ref(new Date())
const isAdditionalOpen = ref(false)
const isAddressOpen = ref(false)
const addressTitle = ref("")
const isAddressSaving = ref(false)
const warehouseStock = ref({})
const isStockLoading = ref(false)
const discounts = ref([])
const discountPrefill = ref({})
const isDiscountReviewed = ref(false)
const isDiscountOpen = ref(false)
const creditPermission = ref(null)
const isCreditOpen = ref(false)
const isCreditLoading = ref(false)
let searchTimer = null

const header = reactive({
	customer: "",
	customerName: "",
	salesPartner: "",
	address: "",
	deliverTo: "",
	transport: "",
	priceList: "",
	dispatchLocation: "",
	packingTeam: "",
	comments: "",
	disableCarton: false,
	standingInstructions: "",
	standingInstructionsDisplay: false,
	instructionRead: false,
	schemes: [],
	transportAcknowledge: true,
	finalizedDiscounts: null,
})

const transportSuggestions = useTransportSuggestions({
	load: getTransportSuggestions,
	address: toRef(header, "address"),
	transport: toRef(header, "transport"),
	toast,
})

const totalBoxes = computed(() => getEditorTotalBoxes(selected.value))
const filteredOrders = computed(() =>
	groupItemsByOrder(available.value).flatMap((order) => {
		const { items, ...rest } = order
		if (!query.value || matchesQuery(rest, query.value)) return [order]
		const matched = items.filter((item) => matchesQuery(item, query.value))
		return matched.length ? [{ ...order, items: matched }] : []
	}),
)
const filteredSelected = computed(() => (query.value ? selected.value.filter((item) => matchesQuery(item, query.value)) : selected.value))

watch(search, (value) => {
	clearTimeout(searchTimer)
	if (!value) query.value = ""
	else searchTimer = setTimeout(() => (query.value = value), 250)
})
watch(() => header.dispatchLocation, () => loadWarehouseStock())

function remember(items) {
	const { quantities, multipliers } = snapshot(items)
	Object.assign(originalQuantities.value, quantities)
	Object.assign(originalMultipliers.value, multipliers)
}

async function load() {
	loading.value = true
	error.value = ""
	try {
		const data = await getPackingSlipEditor(name.value)
		Object.assign(header, {
			customer: data.customer,
			customerName: data.customer_name || data.customer,
			salesPartner: data.sales_partner || "",
			address: data.delivery_address || "",
			deliverTo: data.deliver_to || "",
			transport: data.transport || "",
			priceList: data.price_list || "",
			dispatchLocation: data.dispatch_location || "",
			packingTeam: data.packing_team || "",
			comments: data.packing_slip_comments || "",
			disableCarton: Number(data.disable_carton_slip || 0) === 1,
			standingInstructions: data.standing_instruction || "",
			standingInstructionsDisplay: Boolean(data.standing_instruction_display),
			instructionRead: false,
			schemes: (data.schemes ?? []).map((row) => row.scheme || row).filter(Boolean),
			finalizedDiscounts: null,
		})
		sizeTypes.value = data.size_types ?? {}
		selected.value = (data.items ?? []).map(initializePackedItem)
		available.value = data.slip_data ?? []
		await loadPackingProducts([...selected.value, ...available.value], getOrderProduct)
		await loadWarehouseStock()
		addedKeys.value = new Set()
		originalQuantities.value = {}
		originalMultipliers.value = {}
		remember(selected.value)
		await loadDiscounts()
	} catch (loadError) {
		error.value = loadError?.message || "Unable to load packing slip"
	} finally {
		loading.value = false
	}
}

/** Fusion editor load: the slip's discounts for the review dialog. A failure is shown and keeps the review
 * closed (Save retries), so a failed load is never saved as "no discounts". */
async function loadDiscounts() {
	isDiscountReviewed.value = false
	try {
		const data = await getPackingSlipDiscounts(name.value)
		discounts.value = data?.discounts ?? []
		discountPrefill.value = data ?? {}
		return true
	} catch (discountError) {
		discountPrefill.value = null
		toast.error("Discounts Failed", discountError?.message || "Could not load discounts")
		return false
	}
}

function confirmDiscounts(rows) {
	header.finalizedDiscounts = rows
	isDiscountReviewed.value = true
	isDiscountOpen.value = false
	queueMicrotask(save)
}

function addItem(source) {
	if (addedKeys.value.has(itemKey(source))) return
	search.value = ""
	const item = toAddedItem(source)
	selected.value.push(item)
	remember([item])
	addedKeys.value = new Set([...addedKeys.value, itemKey(source)])
}

function removeItem(item) {
	const key = itemKey(item)
	selected.value = selected.value.filter((candidate) => itemKey(candidate) !== key)
	delete originalQuantities.value[key]
	delete originalMultipliers.value[key]
	if (item._available_key) addedKeys.value = new Set([...addedKeys.value].filter((entry) => entry !== item._available_key))
}

function reorderItems({ item, target }) {
	const rows = [...selected.value]
	const from = rows.findIndex((row) => itemKey(row) === itemKey(item))
	const to = rows.findIndex((row) => itemKey(row) === itemKey(target))
	if (from < 0 || to < 0 || from === to) return
	rows.splice(to, 0, ...rows.splice(from, 1))
	selected.value = rows
}

async function addAdditionalItems({ items, sizeTypes: types }) {
	search.value = ""
	sizeTypes.value = { ...sizeTypes.value, ...types }
	const created = toAdditionalItems(items, header.customer)
	await loadPackingProducts(created, getOrderProduct)
	selected.value.push(...created)
	remember(created)
	loadWarehouseStock()
}

function setAddress(address) {
	return setDeliverTo(header, address, processApi.getDeliverTo)
}

function openAddressDialog(text = "") {
	addressTitle.value = text || header.customerName
	isAddressOpen.value = true
}

async function confirmAddress(address) {
	isAddressSaving.value = true
	try {
		const created = await processApi.createCustomerAddress(header.customer, address)
		if (!created?.name) throw new Error("The address was created without a document name.")
		isAddressOpen.value = false
		header.address = created.name
		if (created.deliver_to) header.deliverTo = created.deliver_to
		else await setAddress(created.name)
		toast.success("Address Created", created.name)
	} catch (addressError) {
		toast.error("Address Creation Failed", addressError?.message || "Unable to create the delivery address.")
	} finally {
		isAddressSaving.value = false
	}
}

function stockFor(item, label) {
	const code = item.items?.[label]
	return code ? (warehouseStock.value[code] ?? null) : null
}

async function loadWarehouseStock() {
	const warehouse = header.dispatchLocation
	warehouseStock.value = {}
	if (!warehouse) return
	const codes = [...new Set([...available.value, ...selected.value].flatMap((item) => Object.values(item.items ?? {})))]
	isStockLoading.value = true
	try {
		const stock = await processApi.getWarehouseStock(warehouse, codes)
		if (header.dispatchLocation === warehouse) warehouseStock.value = stock ?? {}
	} catch (stockError) {
		toast.error("Warehouse Stock Failed", stockError?.message || "Unable to load warehouse stock.")
	} finally {
		isStockLoading.value = false
	}
}

async function focusFirstError() {
	await nextTick()
	const field = Object.keys(errors.value)[0]
	const element = formRoot.value?.querySelector(`[data-field="${field}"]`)
	element?.scrollIntoView({ behavior: "smooth", block: "center" })
	element?.querySelector("input, textarea, button")?.focus({ preventScroll: true })
}

async function save() {
	if (saving.value) return
	saving.value = true
	try {
		if (!selected.value.length) return toast.warn("Items Required", "Add at least one item before saving.")
		if (header.standingInstructionsDisplay && !header.instructionRead) {
			toast.warn("Standing Instructions", "Read and confirm the standing instructions before saving.")
			await nextTick()
			instructionsRef.value?.focusAction()
			return
		}
		errors.value = getHeaderErrors(header)
		if (Object.keys(errors.value).length) return focusFirstError()
		const itemError = getItemError(selected.value)
		if (itemError) return toast.warn(...itemError)
		if (header.schemes.length > 1 && !(await isMultipleSchemesAllowed())) return toast.warn("Schemes Not Allowed", "Only one scheme is applicable.")
		const transportState = await canAllowTransport(header.address, header.transport)
		if (transportState?.block) return toast.warn("Transport Not Serviceable", "The selected transport does not serve this postal code.")
		if (!isDiscountReviewed.value) {
			if (discountPrefill.value || (await loadDiscounts())) isDiscountOpen.value = true
			return
		}
		if (header.disableCarton) {
			for (const item of selected.value) item.carton_nos = []
		} else {
			const cartonError = calculateCartonAssignments(selected.value)
			if (cartonError) return toast.warn("Carton Split Failed", cartonError)
		}
		previewDate.value = new Date()
		isPreviewOpen.value = true
	} catch (previewError) {
		toast.error("Preview Failed", previewError?.message || "Unable to prepare the packing slip preview")
	} finally {
		saving.value = false
	}
}

async function persistAllowedEdit() {
	const result = await editPackingSlip(name.value, makePackingSlipRequest(header, selected.value, originalQuantities.value))
	toast.success("Packing Slip Saved", `${result?.name || name.value} was updated`)
	isPreviewOpen.value = false
	await router.push({ name: "packing-slips" })
}

/** Fusion persist: the customer credit gate first, then the save. */
async function persist() {
	if (saving.value) return
	saving.value = true
	try {
		const permission = await processApi.getPackingSlipCreditPermission(header.customer)
		creditPermission.value = permission
		const step = getCreditStep(permission)
		if (step === "pending") return toast.warn("Approval request pending", permission.message)
		if (step === "dialog") return (isCreditOpen.value = true)
		if (step === "blocked") return toast.warn("Customer credit status blocks this packing slip", permission?.message)
		await persistAllowedEdit()
	} catch (saveError) {
		toast.error("Save Failed", saveError?.message || "Unable to save packing slip")
	} finally {
		saving.value = false
	}
}

/** Fusion confirmCreditOverride of the editor: request and stay, or approve once and save. */
async function confirmCreditOverride() {
	if (isCreditLoading.value) return
	isCreditLoading.value = true
	saving.value = true
	try {
		if (creditPermission.value?.requires_request) {
			const permission = await processApi.requestPackingSlipCreditOverride(header.customer)
			creditPermission.value = permission
			isCreditOpen.value = false
			return toast.success("Approval request raised", permission?.message || `A one-time Packing Slip approval was requested for ${header.customer}.`)
		}
		const permission = await processApi.confirmPackingSlipCreditOverride(header.customer)
		creditPermission.value = permission
		if (!permission?.allowed) throw new Error(permission?.message || `${header.customer} remains blocked for Packing Slip creation.`)
		isCreditOpen.value = false
		await persistAllowedEdit()
	} catch (requestError) {
		toast.error("Credit approval failed", requestError?.message || "Unable to continue this Packing Slip.")
	} finally {
		isCreditLoading.value = false
		saving.value = false
	}
}

function onKeydown(event) {
	if (!(event.ctrlKey || event.metaKey) || event.key.toLowerCase() !== "f") return
	event.preventDefault()
	searchInput.value?.focus()
}

onMounted(() => {
	window.addEventListener("keydown", onKeydown)
	load()
})

onBeforeUnmount(() => {
	window.removeEventListener("keydown", onKeydown)
	clearTimeout(searchTimer)
})

const card = "rounded-md border border-outline-gray-2 bg-surface-cards"
</script>

<template>
	<!-- Fusion keeps the title and search fixed; only the orders and form scroll. -->
	<section class="flex h-full min-w-0 flex-col" data-packing-slip-editor>
		<div v-if="saving && isPreviewOpen" class="fixed inset-0 z-[2000] grid place-items-center bg-surface-white/70 backdrop-blur-[2px]" role="status" aria-live="assertive">
			<div class="grid justify-items-center gap-3 rounded-lg border border-outline-gray-2 bg-surface-cards px-6 py-5 shadow-lg">
				<Spinner :size="28" class="text-accent" />
				<p class="text-base font-semibold text-ink-gray-9">Saving packing slip…</p>
			</div>
		</div>

		<PageHeader :title="name" back-label="Back to packing slips" back-outlined @back="router.push({ name: 'packing-slips' })">
			<template #subtitle>
				<p class="truncate text-sm text-ink-gray-5">Edit packing slip items and delivery details</p>
			</template>
			<template #actions>
				<div class="rounded-md border border-outline-gray-2 px-3 py-1.5 text-sm" data-field="packing-slip-total-boxes">
					Total boxes: <strong>{{ formatNumber(totalBoxes) }}</strong>
				</div>
				<Button variant="solid" :loading="saving" :disabled="saving || loading || Boolean(error)" @click="save">
					<Icon name="save" :size="14" />Save Changes
				</Button>
			</template>
		</PageHeader>

		<div v-if="!loading && !error" class="border-b border-outline-gray-1 bg-surface-cards px-3 py-2 sm:px-4">
			<div class="relative">
				<Icon name="search" :size="15" class="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-ink-gray-5" />
				<input
					ref="searchInput"
					v-model="search"
					type="search"
					class="h-control w-full rounded-sm border border-outline-gray-2 bg-surface-cards pr-2 pl-8 text-sm text-ink-gray-8 focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none"
					placeholder="Search orders or items (Ctrl+F)"
					aria-label="Search packing slip items"
				/>
			</div>
		</div>

		<div v-if="loading" class="grid min-h-0 flex-1 content-start gap-3 overflow-y-auto py-3" role="status" aria-label="Loading packing slip editor">
			<div class="h-22 animate-pulse rounded-xl bg-surface-gray-2" />
			<div v-for="index in 3" :key="index" class="h-36 animate-pulse rounded-xl bg-surface-gray-2" />
		</div>
		<div v-else-if="error" class="m-4 rounded-lg border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">{{ error }}</div>

		<div v-else ref="formRoot" class="min-h-0 min-w-0 flex-1 overflow-y-auto bg-surface-gray-1 p-3 sm:p-4">
			<div class="mx-auto grid w-full min-w-0 gap-3 md:w-[80vw] md:max-w-full">
				<section v-for="order in filteredOrders" :key="order.order" :class="card" data-order-panel>
					<div class="flex flex-wrap justify-between gap-2 border-b border-outline-gray-1 px-3 py-2">
						<p class="text-base text-ink-gray-8">Order Date: {{ formatDate(order.orderDate) }}</p>
						<h2 class="text-base text-ink-gray-9">
							Order: {{ order.order }} <span v-if="order.orderType">({{ order.orderType }})</span>
						</h2>
					</div>
					<div class="p-3">
						<OrderProcessItemsTable :items="order.items" :size-types="sizeTypes">
							<template #action="{ item }">
								<Button
									v-if="!addedKeys.has(itemKey(item))"
									variant="solid"
									class="border-surface-green-3 bg-surface-green-3 hover:bg-surface-green-3"
									:disabled="saving"
									@click="addItem(item)"
								>
									<Icon name="plus" :size="13" />Add
								</Button>
							</template>
						</OrderProcessItemsTable>
					</div>
					<dl class="border-t border-outline-gray-1 text-sm">
						<div class="grid grid-cols-[130px_1fr] gap-2 border-b border-outline-gray-1 px-3 py-1.5">
							<dt class="font-semibold">Price List</dt>
							<dd>{{ order.priceList || "—" }}</dd>
						</div>
						<div class="grid grid-cols-[130px_1fr] gap-2 border-b border-outline-gray-1 px-3 py-1.5">
							<dt class="font-semibold">Order Comments</dt>
							<dd class="whitespace-pre-wrap">{{ order.comment || "—" }}</dd>
						</div>
						<div class="grid grid-cols-[130px_1fr] gap-2 px-3 py-1.5">
							<dt class="font-semibold">Transport</dt>
							<dd>{{ order.transport || "—" }}</dd>
						</div>
					</dl>
				</section>
				<section v-if="!filteredOrders.length" :class="card" class="p-8 text-center text-sm text-ink-gray-5" data-empty>
					{{ search ? "No available orders or items match your search." : "No pending order items." }}
				</section>

				<PackingSlipHeaderForm
					v-model:deliver-to="header.deliverTo"
					v-model:price-list="header.priceList"
					section="identity"
					:address="header.address"
					:customer="header.customer"
					:price-list-editable="boot.isInternal"
					:errors="errors"
					@update:address="setAddress"
					@address-create="openAddressDialog"
				/>

				<PackingItemsEditor
					:items="filteredSelected"
					:size-types="sizeTypes"
					:original-quantities="originalQuantities"
					:original-multipliers="originalMultipliers"
					:stock-provider="header.dispatchLocation ? stockFor : null"
					:stock-loading="isStockLoading"
					:disable-carton="header.disableCarton"
					@remove="removeItem"
					@quantity-change="({ item, key, value }) => (item.qty[key] = value)"
					@multiplier-change="({ item, value }) => (item.multiplier = value)"
					@carton-change="({ item, value }) => (item.carton = value)"
					@split-change="({ item, value }) => (item.split = value)"
					@reorder="reorderItems"
				/>
				<div class="-mt-1 flex justify-start">
					<Button variant="solid" class="border-surface-green-3 bg-surface-green-3 hover:bg-surface-green-3" @click="isAdditionalOpen = true">
						<Icon name="plus" :size="14" />Add Additional Order Items
					</Button>
				</div>

				<PackingSlipHeaderForm
					v-model:transport="header.transport"
					v-model:comments="header.comments"
					v-model:disable-carton="header.disableCarton"
					v-model:schemes="header.schemes"
					v-model:dispatch-location="header.dispatchLocation"
					v-model:packing-team="header.packingTeam"
					section="logistics"
					:errors="errors"
					:sales-partner="header.salesPartner"
					:suggestions-loading="transportSuggestions.isLoading.value"
					@transport-suggestions="transportSuggestions.open"
				/>

				<StandingInstructions
					v-if="header.standingInstructionsDisplay"
					ref="instructions"
					v-model:confirmed="header.instructionRead"
					:instructions="header.standingInstructions"
				/>
			</div>
		</div>

		<AdditionalItemsDialog v-model:open="isAdditionalOpen" @add="addAdditionalItems" />
		<CustomerAddressDialog v-model:open="isAddressOpen" :default-title="addressTitle" :loading="isAddressSaving" @confirm="confirmAddress" />

		<TransportSuggestionsDialog
			v-model:open="transportSuggestions.isOpen.value"
			:suggestions="transportSuggestions.suggestions.value"
			@choose="transportSuggestions.choose"
		/>
		<DiscountsDialog
			v-model:open="isDiscountOpen"
			title="Review Packing Slip Discounts"
			:rows="discounts"
			:apply-freight-charges="Boolean(discountPrefill?.apply_freight_charges)"
			:suggested-per-carton="Number(discountPrefill?.suggested_per_carton || 0)"
			@confirm="confirmDiscounts"
		/>

		<Dialog v-model:open="isPreviewOpen" title="Packing Slip Preview" size="xl">
			<PackingSlipPreview
				:form="header"
				:items="selected"
				:size-types="sizeTypes"
				:customer-name="header.customerName"
				:total-boxes="totalBoxes"
				:preview-date="previewDate"
			/>
			<!-- Opened from Save Packing Slip, so it stacks over the preview (Fusion ConfirmDialog). -->
			<CreditWarningDialog
				v-model:open="isCreditOpen"
				:permission="creditPermission"
				:customer="header.customer"
				:loading="isCreditLoading"
				@confirm="confirmCreditOverride"
			/>
			<template #footer>
				<Button variant="outline" :disabled="saving" @click="isPreviewOpen = false">Back</Button>
				<Button variant="solid" :loading="saving" :disabled="saving" @click="persist">Save Packing Slip</Button>
			</template>
		</Dialog>
	</section>
</template>
