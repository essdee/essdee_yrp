<script setup>
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import OrderItemDialog from "@/components/orders/OrderItemDialog.vue"
import { getProductCells, toGrid } from "@/components/orders/editor"
import { computed, reactive, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { createReturnGoods, getFormOptions, getProduct, getReturnGoodsForm, updateReturnGoods, searchProducts } from "@/api/return-goods"
import { formatCurrency, formatNumber } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import DateInput from "@/components/ui/DateInput.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { fromSalesRouteName } from "@/router/sales-route-names"
import { useItemSizesStore } from "@/stores/item-sizes"
import { useToastStore } from "@/stores/toast"
import { DATE_RANGE, emptyForm, getFormTotals, toPayload, validateForm } from "./form"

/** Fusion ReturnGoodsCreateDialog, on /return-goods/create and /return-goods/edit/:name. */
const emit = defineEmits(["changed"])
const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const itemSizes = useItemSizesStore()
const name = computed(() => (fromSalesRouteName(route.name) === "return-goods-edit" ? String(route.params.name) : ""))
const form = reactive(emptyForm())
const salesperson = computed(() => form.type === "Salesperson Return")
const options = ref({ types: [], receipt_types: [], uoms: [], deduction_types: [] })
const products = reactive({})
const itemDialog = ref(false)
const formGrid = computed(() => toGrid(form.items, itemSizes.sizeTypes))
const newItem = ref("")
const isAddingItem = ref(false)

/** Load variant choices while reusing the shared size catalogue. */
async function loadProduct(name) {
	const [product] = await Promise.all([getProduct(name), itemSizes.ensureLoaded()])
	return { ...product, size_types: itemSizes.sizeTypes }
}

/** Add a zero-filled size row, or open attribute choices when the template needs them. */
async function addItem() {
	isAddingItem.value = true
	try {
		const product = await loadProduct(newItem.value)
		const choices = Object.entries(product.attribute_values ?? {})
		if (choices.some(([, values]) => values.length > 1)) return (itemDialog.value = true)
		const attributes = Object.fromEntries(choices.map(([key, values]) => [key, values[0]]))
		const labels = getProductCells(product, attributes).map((cell) => cell.label)
		saveItem({ ...product, key: `new-${Date.now()}`, attributes, available_values: labels, qty: {}, comment: "" })
		newItem.value = ""
	} catch (error) {
		toast.error("Error", error?.message || "Failed to fetch item details")
	} finally {
		isAddingItem.value = false
	}
}

function saveItem(line) {
	products[line.product] = { ...line, cells: Object.keys(line.qty).map((label) => ({ label })) }
	form.items.push({ ...line, qty: { ...Object.fromEntries((line.available_values ?? []).map((label) => [label, 0])), ...line.qty }, uom: options.value.uoms[0], carton_no: null })
}
const deduction = reactive({ type: "", amount: 0 })
const isLoading = ref(false)
const isSaving = ref(false)
const open = computed({ get: () => true, set: (value) => !value && close() })
const sectionHead = "border-b border-outline-gray-1 bg-surface-gray-1 px-3 py-2 text-xs font-semibold tracking-wide text-ink-gray-8 uppercase"
const totals = computed(() => getFormTotals(form.items, options.value.uoms[0]))
const cellInput =
	"h-control w-16 rounded-sm border border-outline-gray-2 bg-surface-cards px-1 text-center text-sm tabular-nums focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none"

function close() {
	router.replace({ name: "return-goods", query: route.query })
}

function addDeduction() {
	if (!deduction.type) return
	const amount = Number(deduction.amount)
	if (!(amount > 0)) return toast.error("Validation", "Deduction amount must be positive")
	form.deductions.push({ deduction_type: deduction.type, amount })
	Object.assign(deduction, { type: "", amount: 0 })
}

async function submit() {
	const invalid = validateForm(form)
	if (invalid) return toast.error("Validation", invalid)
	isSaving.value = true
	try {
		if (name.value) await updateReturnGoods(name.value, toPayload(form))
		else await createReturnGoods(toPayload(form))
		toast.success(name.value ? "Updated" : "Created", `Return Goods ${name.value ? "updated" : "created"} successfully`)
		emit("changed")
		router.replace(name.value ? { name: "return-goods-detail", params: { name: name.value } } : { name: "return-goods", query: { tab: "draft" } })
	} catch (error) {
		toast.error("Create Failed", error?.message || "Failed to create return goods")
	} finally {
		isSaving.value = false
	}
}

async function load() {
	isLoading.value = true
	Object.assign(form, emptyForm())
	try {
		[options.value] = await Promise.all([getFormOptions(), itemSizes.ensureLoaded()])
		if (!name.value) return
		const saved = await getReturnGoodsForm(name.value)
		Object.assign(products, saved.products)
		Object.assign(form, emptyForm(saved, products))
	} catch (error) {
		toast.error("Error", error?.message || "Failed to load return goods")
		close()
	} finally {
		isLoading.value = false
	}
}

watch(name, load, { immediate: true })
</script>

<template>
	<Dialog v-model:open="open" :title="name ? `Edit ${name}` : 'Create Return Goods'" icon="rotateCcw" size="full">
		<p v-if="isLoading" class="flex items-center justify-center gap-2 py-10 text-sm text-ink-gray-5"><Spinner :size="16" />Preparing return goods details…</p>
		<div v-else class="flex flex-col gap-4" data-return-goods-form>
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
				<Select v-model="form.type" label="Type" :options="options.types" />
				<Select v-if="!salesperson" v-model="form.customer_receipt_type" label="Customer Receipt Type" :options="options.receipt_types" />
				<LinkInput v-if="!salesperson" v-model="form.customer" label="Customer" doctype="Customer" placeholder="Select customer..." required />
				<LinkInput v-else v-model="form.sales_person" label="Sales Person" doctype="Sales Person" placeholder="Select Sales Person..." required />
				<LinkInput v-if="!salesperson" v-model="form.warehouse" label="Warehouse" doctype="Warehouse" placeholder="Select warehouse..." required />
			</div>

			<section class="overflow-hidden rounded-md border border-outline-gray-2" data-form-items>
				<p :class="sectionHead" class="flex items-center justify-between">
					Item Details<span class="font-normal normal-case">{{ form.items.length }} item{{ form.items.length === 1 ? "" : "s" }}</span>
				</p>
				<div class="flex items-end gap-2 border-b border-outline-gray-1 px-3 py-2">
					<div class="min-w-0 flex-1"><LinkInput v-model="newItem" label="Item" doctype="Item" placeholder="Search item..." :search="searchProducts" /></div>
					<Button variant="solid" :disabled="!newItem || isAddingItem" :loading="isAddingItem" @click="addItem"><Icon name="plus" :size="14" />Add Item</Button>
				</div>
				<p v-if="!form.items.length" class="px-3 py-6 text-center text-xs text-ink-gray-5">No items added. Select an item above and click "Add Item".</p>
				<div v-else class="p-3">
					<ItemSizeGrid :grid="formGrid" :sortable="false" editable compact :trailing-columns="[{ key: 'uom', label: 'UOM' }, { key: 'carton_no', label: 'Carton' }, { key: 'comment', label: 'Comments' }, { key: 'remove', label: '' }].filter(column => !salesperson || !['uom', 'carton_no'].includes(column.key))" @quantity-change="({ key, label, value }) => form.items.find((line) => line.key === key).qty[label] = value">
						<template #trailing="{ group, column }">
							<Select v-if="column.key === 'uom'" v-model="form.items.find((line) => line.key === group.key).uom" :options="options.uoms" aria-label="UOM" />
							<input v-else-if="column.key === 'carton_no'" v-model.number="form.items.find((line) => line.key === group.key).carton_no" type="number" min="1" :class="cellInput" :aria-label="`${group.product_name} carton`" />
							<Textarea v-else-if="column.key === 'comment'" v-model="form.items.find((line) => line.key === group.key).comment" rows="2" aria-label="Comments" />
							<Button v-else variant="ghost" :aria-label="`Remove ${group.product_name}`" @click="form.items = form.items.filter((line) => line.key !== group.key)"><Icon name="trash" :size="14" /></Button>
						</template>
					</ItemSizeGrid>
				</div>
				<p v-if="form.items.length" class="flex justify-end gap-4 border-t border-outline-gray-1 bg-surface-gray-1 px-3 py-2 text-xs" data-form-totals>
					<span>Total Boxes: <strong class="tabular-nums">{{ formatNumber(totals.boxes) }}</strong></span>
					<span>Total Pieces: <strong class="tabular-nums">{{ formatNumber(totals.pieces) }}</strong></span>
				</p>
			</section>

			<section v-if="!salesperson" class="overflow-hidden rounded-md border border-outline-gray-2" data-form-deductions>
				<p :class="sectionHead">Deductions</p>
				<div class="flex items-end gap-2 border-b border-outline-gray-1 px-3 py-2">
					<div class="min-w-0 flex-1"><Select v-model="deduction.type" label="Deduction Type" placeholder="Select type" :options="options.deduction_types" /></div>
					<div class="w-32"><Input v-model="deduction.amount" label="Amount" type="number" min="0" placeholder="Amount" /></div>
					<Button variant="solid" aria-label="Add deduction" :disabled="!deduction.type || !(Number(deduction.amount) > 0)" @click="addDeduction"><Icon name="plus" :size="14" /></Button>
				</div>
				<p v-for="(row, index) in form.deductions" :key="index" class="flex items-center gap-2 border-b border-outline-gray-1 px-3 py-1.5 text-sm">
					<span class="flex-1">{{ row.deduction_type }}</span>
					<span class="font-medium text-ink-red-4 tabular-nums">{{ formatCurrency(row.amount) }}</span>
					<Button variant="ghost" aria-label="Remove deduction" @click="form.deductions.splice(index, 1)"><Icon name="trash" :size="12" /></Button>
				</p>
				<p v-if="!form.deductions.length" class="px-3 py-2 text-center text-xs text-ink-gray-5">No deductions added</p>
			</section>

			<div v-if="!salesperson" class="grid grid-cols-1 gap-3 sm:grid-cols-3">
				<Input v-model="form.transport" label="Transport" placeholder="Enter transport..." required />
				<Input v-model="form.lr_number" label="LR Number" placeholder="LR Number" required />
				<DateInput v-model="form.lr_date" label="LR Date" v-bind="DATE_RANGE()" required />
			</div>
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-4">
				<Input v-if="!salesperson" v-model="form.lr_amount" label="LR Amount" type="number" placeholder="0" />
				<Input v-if="!salesperson" v-model="form.ewaybill_no" label="E-Way Bill No" placeholder="E-Way Bill No" />
				<Input v-if="!salesperson" v-model="form.no_of_cartons" label="No of Cartons" type="number" placeholder="0" required />
				<DateInput v-model="form.received_date" label="Received Date" v-bind="DATE_RANGE()" required />
			</div>
			<div v-if="!salesperson" class="grid grid-cols-1 gap-3 sm:grid-cols-3">
				<DateInput v-model="form.opened_at" label="Opened At" v-bind="DATE_RANGE()" required />
				<LinkInput v-model="form.verified_by" label="Verified By" doctype="EYP Packing User" placeholder="Select verifier..." required />
				<Input v-model="form.customer_doc_no" label="Customer Doc No" placeholder="Customer Document No" />
			</div>
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
				<DateInput v-if="!salesperson" v-model="form.customer_doc_date" label="Customer Invoice Date" v-bind="DATE_RANGE()" />
				<div :class="salesperson ? 'sm:col-span-3' : 'sm:col-span-2'"><Textarea v-model="form.comments" label="Comments" rows="2" placeholder="Any additional comments..." /></div>
			</div>
		</div>
		<template #footer>
			<Button variant="outline" :disabled="isSaving" @click="close">Cancel</Button>
			<Button variant="solid" :loading="isSaving" :disabled="isLoading" @click="submit"><Icon name="save" :size="14" />{{ name ? "Update" : "Save" }}</Button>
		</template>
	</Dialog>
	<OrderItemDialog v-model:open="itemDialog" :uom="salesperson ? 'Pieces' : options.uoms[0]" :search="searchProducts" :get-product="loadProduct" :has-multiplier="false" @save="saveItem" />
</template>
