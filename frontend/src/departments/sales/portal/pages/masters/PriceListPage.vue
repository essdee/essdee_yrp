<script setup>
import { computed, onBeforeUnmount, reactive, ref, useTemplateRef, watch } from "vue"
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from "vue-router"
import {
	createPriceList,
	getPriceFileUrl,
	getPriceGrid,
	getPriceList,
	getPriceListPrintUrl,
	savePrices,
	updatePriceList,
} from "@/api/masters"
import PriceGrid from "@/components/masters/prices/PriceGrid.vue"
import PriceListForm from "@/components/masters/prices/PriceListForm.vue"
import { MAX_CHANGES, fillRow, getChanges, getDisplayUoms, getGridFilters, getPriceCells, normalizeUom } from "@/components/masters/prices/grid"
import { serverCategoryFilter } from "@/config/lists/products"
import IconButton from "@/components/common/IconButton.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import FilterControl from "@/components/list/FilterControl.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { can } from "@/permissions"
import { useToastStore } from "@/stores/toast"

/** Standard Item Prices grouped by size range, loaded in one call. */
const ITEM_DEBOUNCE_MS = 300
const COLUMN_FILTERS = [
	{ fieldname: "item_group", label: "Item Group", type: "link", doctype: "Item Group" },
	{ fieldname: "size_range", label: "Size Range", type: "link", doctype: "SD YRP FG Item Size Range" },
	{ fieldname: "size_type", label: "Size Type", type: "link", doctype: "SD YRP FG Item Size Type" },
	{ fieldname: "is_free", label: "Free", type: "select", options: ["", "Paid", "Free"] },
	{ fieldname: "unpriced", label: "Unpriced only", type: "check" },
	{ ...serverCategoryFilter, multiple: true },
]
const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const form = useTemplateRef("form")

const priceList = ref(null)
const bulkEdit = ref(false)
const priceListName = computed(() => route.query.price_list || "")
const displayUom = ref("")
const itemFilter = ref("")
const columns = reactive({ item_group: "", size_range: "", size_type: "", is_free: "", unpriced: "", categories: "" })
const groups = ref([])
const edits = ref({})
const isLoading = ref(false)
const isSaving = ref(false)
const isEditOpen = ref(false)
let generation = 0
let itemTimer = null

const isNew = computed(() => route.query.price_action === "new")
// A save freezes edits until its reload completes.
const isBusy = computed(() => isSaving.value)
const canEditPrices = computed(() => Boolean(priceList.value?.permissions.can_edit_prices && priceList.value.selling && priceList.value.enabled))
// Select one item or explicitly enable bulk editing.
const canChange = computed(() => canEditPrices.value && !isBusy.value && (Boolean(itemFilter.value) || bulkEdit.value))
// Prices are entered per piece only; the grid makes other units view-only.
const isPieceView = computed(() => normalizeUom(displayUom.value) === normalizeUom(priceList.value?.uom))
const cells = computed(() => getPriceCells(groups.value))
const changes = computed(() => getChanges(edits.value, cells.value))
const serverFilters = computed(() => getGridFilters(itemFilter.value, columns))
const uomOptions = computed(() => getDisplayUoms(groups.value, priceList.value?.uom))
const hasFilters = computed(() => Boolean(itemFilter.value || Object.values(columns).some(Boolean)))

function confirmDiscard() {
	return !changes.value.length || window.confirm("You have unsaved price changes. Discard them?")
}

async function loadPriceList() {
	if (isNew.value) return
	try {
		if (!priceListName.value) return
		const requested = priceListName.value
		const detail = await getPriceList(requested)
		if (requested !== priceListName.value) return false
		priceList.value = detail
		if (!displayUom.value) displayUom.value = detail.uom
		return true
	} catch {
		router.replace({ name: "masters", query: { tab: "prices" } }) // the call has shown its toast
	}
}

async function loadGrid() {
	const current = ++generation
	isLoading.value = true
	try {
		const rows = await getPriceGrid({ price_list: priceListName.value, filters: serverFilters.value })
		if (current !== generation) return
		groups.value = rows
		edits.value = {}
		if (!uomOptions.value.includes(displayUom.value)) displayUom.value = priceList.value.uom
	} catch {
		// the call has shown its toast
	} finally {
		if (current === generation) isLoading.value = false
	}
}

async function load() {
	generation += 1
	groups.value = []
	edits.value = {}
	if (isNew.value) return
	if (await loadPriceList()) await loadGrid()
}

watch(() => [route.query.price_list, route.query.price_action], load, { immediate: true })
watch(itemFilter, () => {
	clearTimeout(itemTimer)
	itemTimer = setTimeout(loadGrid, ITEM_DEBOUNCE_MS)
})

function setColumnFilter(fieldname, value) {
	if (!confirmDiscard()) return
	columns[fieldname] = value
	loadGrid()
}

function clearFilters() {
	if (!confirmDiscard()) return
	Object.keys(columns).forEach((key) => { columns[key] = "" })
	if (itemFilter.value) itemFilter.value = ""
	else loadGrid()
}

function editCell(key, value) {
	edits.value = { ...edits.value, [key]: value }
}

function fillCells(row, value) {
	edits.value = fillRow(edits.value, row, value, displayUom.value)
}

async function save() {
	if (isBusy.value) return
	if (changes.value.length > MAX_CHANGES) return toast.show({ title: `Save at most ${MAX_CHANGES} prices at a time`, tone: "warning" })
	isSaving.value = true
	try {
		const summary = await savePrices(priceListName.value, changes.value)
		toast.show({ title: "Saved", message: `${summary.created} created, ${summary.updated} updated`, tone: "success" })
		edits.value = {}
		await Promise.all([loadPriceList(), loadGrid()])
	} catch {
		// the call has shown its toast; nothing was saved
	} finally {
		isSaving.value = false
	}
}

async function savePriceList() {
	const values = form.value.getValues()
	try {
		if (isNew.value) {
			if (!can("components.masterActions.createPriceList")) return
			const created = await createPriceList(values)
			toast.show({ title: "Price List created", tone: "success" })
			return router.replace({ name: "masters", query: { tab: "prices", price_list: created.name } })
		}
		if (!Object.keys(values).length) return (isEditOpen.value = false)
		priceList.value = await updatePriceList(priceList.value.name, values, priceList.value.modified)
		isEditOpen.value = false
		toast.show({ title: "Price List saved", tone: "success" })
	} catch {
		// the call has shown its toast
	}
}

function download() {
	window.open(getPriceFileUrl(priceListName.value, serverFilters.value, displayUom.value), "_blank", "noopener")
}

function print() {
	window.open(getPriceListPrintUrl(priceListName.value, serverFilters.value, undefined, displayUom.value), "_blank", "noopener")
}

function warnBeforeUnload(event) {
	if (changes.value.length) event.preventDefault()
}

window.addEventListener("beforeunload", warnBeforeUnload)
onBeforeUnmount(() => {
	generation += 1
	clearTimeout(itemTimer)
	window.removeEventListener("beforeunload", warnBeforeUnload)
})
onBeforeRouteLeave(() => confirmDiscard())
onBeforeRouteUpdate((to, from) => {
	if (to.query.tab !== from.query.tab || to.query.price_list !== from.query.price_list || to.query.price_action !== from.query.price_action) return confirmDiscard()
})
</script>

<template>
	<section class="flex min-h-full flex-col" data-price-list-page>
		<PageHeader :title="isNew ? 'New Price List' : 'Price Detail'" back-label="Back to price lists" @back="router.push({ name: 'masters', query: { tab: 'prices' } })">
			<template #subtitle>
				<p class="truncate text-xs text-ink-gray-5">{{ isNew ? "Masters · Prices" : "Manage and update item pricing across variants" }}</p>
			</template>
			<template v-if="isNew && can('components.masterActions.createPriceList')" #actions><Button variant="solid" @click="savePriceList"><Icon name="save" :size="14" />Save</Button></template>
			<template v-else-if="route.query.price_list" #actions>
				<IconButton v-if="priceList?.permissions.can_edit" icon="pencil" label="Edit Price List" @click="isEditOpen = true" />
			</template>
		</PageHeader>

		<div v-if="isNew" class="flex-1 bg-surface-gray-1 p-3">
			<section class="mx-auto w-full max-w-3xl rounded-lg border border-outline-gray-2 bg-surface-cards p-4"><PriceListForm ref="form" /></section>
		</div>

		<div v-else-if="priceList" class="flex-1 overflow-y-auto bg-surface-gray-1 p-4 sm:p-6">
			<div class="mx-auto max-w-[1600px] space-y-6">
				<section class="overflow-hidden rounded-xl border border-outline-gray-2 bg-surface-cards" data-price-filters>
					<div class="flex flex-col gap-2 border-b border-outline-gray-1 bg-surface-gray-1 px-4 py-2 sm:flex-row sm:items-center sm:justify-between">
						<span class="text-[11px] font-bold tracking-wider text-ink-gray-5 uppercase">Filters &amp; Actions</span>
						<div class="flex items-center gap-2">
							<button v-if="hasFilters" type="button" class="flex items-center gap-1 text-xs text-ink-red-4" data-price-clear @click="clearFilters"><Icon name="close" :size="14" />Clear All</button>
							<IconButton icon="download" label="Download Price (XLSX Format)" data-price-download @click="download" />
							<IconButton icon="printer" label="Print Price List" data-price-print @click="print" />
							<Button v-if="canEditPrices" variant="solid" :loading="isSaving" :disabled="!canChange || !changes.length" @click="save">Save</Button>
						</div>
					</div>
					<div class="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-4">
						<LinkInput v-model="itemFilter" doctype="Item" label="Select Item" query-key="template" placeholder="Search item name..." />
						<Select v-model="displayUom" label="View prices in" :options="uomOptions" />
						<Input :model-value="priceListName" label="Price List" readonly />
					</div>
					<div v-if="canEditPrices" class="px-4 pb-4">
						<Button variant="outline" :disabled="isBusy" @click="bulkEdit = !bulkEdit">{{ bulkEdit ? 'Finish bulk edit' : 'Bulk edit' }}</Button>
						<p v-if="!isPieceView" class="mt-2 text-xs text-ink-gray-5" data-price-piece-note>Prices are entered per piece. Switch the unit to {{ priceList.uom }} to edit.</p>
					</div>
					<div class="grid gap-3 border-t border-outline-gray-1 px-4 py-3 [--control-height:28px] sm:grid-cols-2 xl:grid-cols-4" data-price-column-filters>
						<FilterControl v-for="filter in COLUMN_FILTERS" :key="filter.fieldname" :class="filter.component && 'sm:col-span-2'" :model-value="columns[filter.fieldname]" :filter="filter" @update:model-value="setColumnFilter(filter.fieldname, $event)" />
					</div>
				</section>

				<div v-if="isLoading" class="flex flex-col items-center justify-center py-20 text-center">
					<Spinner :size="32" class="mb-4 text-accent" />
					<h3 class="text-lg font-bold text-ink-gray-9">Loading Items...</h3>
					<p class="mt-2 max-w-xs text-sm text-ink-gray-5">Fetching item price rows.</p>
				</div>
				<div v-else-if="!groups.length" class="flex flex-col items-center justify-center py-20 text-center">
					<span class="mb-4 grid size-16 place-items-center rounded-full bg-surface-gray-2 text-ink-gray-5"><Icon name="tag" :size="32" /></span>
					<h3 class="text-lg font-bold text-ink-gray-9">No Items Found</h3>
					<p class="mt-2 max-w-xs text-sm text-ink-gray-5">Try changing the selected item filter.</p>
				</div>
				<template v-else>
					<PriceGrid :display-uom="displayUom" :order-uom="priceList.order_uom" :groups="groups" :edits="edits" :is-editable="canChange" @edit="editCell" @fill="fillCells" />
					<p v-if="changes.length" class="text-xs font-semibold text-ink-amber-3">You have unsaved price changes.</p>
				</template>
			</div>
		</div>

		<Dialog v-model:open="isEditOpen" title="Edit Price List">
			<PriceListForm v-if="isEditOpen" ref="form" :price-list="priceList" />
			<template #actions>
				<Button variant="outline" @click="isEditOpen = false">Cancel</Button>
				<Button variant="solid" @click="savePriceList">Save</Button>
			</template>
		</Dialog>
	</section>
</template>
