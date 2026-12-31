<script setup>
import { displayAttributes } from "@/utils/item-attributes"
import { computed, reactive, ref, useTemplateRef, watch } from "vue"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import { toGrid, getProductCells } from "./editor"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useToastStore } from "@/stores/toast"
import { getOrderProduct, searchProducts } from "@/api/orders"
import { getBaseBoxes, getQuantityLabel, validateItem } from "./editor"

/** Fusion OrderItemEditorDialog: one Product, a quantity per size, multiplier and comment. */
const props = defineProps({
	initialItem: { type: Object, default: null },
	uom: { type: String, default: "Boxes" },
	search: { type: Function, default: searchProducts },
	getProduct: { type: Function, default: getOrderProduct },
	hasMultiplier: { type: Boolean, default: true },
	hasComments: { type: Boolean, default: true },
	/** Fusion stock entry lines: a Lot per item. */
	showLot: Boolean,
	/** Combo orders: the only templates Add Item may pick, as `[{value, label}]`. */
	allowedItems: { type: Array, default: () => [] },
})
const emit = defineEmits(["save"])
const open = defineModel("open", { type: Boolean, default: false })

const toast = useToastStore()
const root = useTemplateRef("root")
const product = ref("")
const metadata = ref(null)
const isLoading = ref(false)
const form = reactive({ qty: {}, attributes: {}, multiplier: 1, comment: "", lot: "" })
let loadSequence = 0

const visibleAttributes = computed(() => displayAttributes(metadata.value?.attribute_values))
const cells = computed(() => getProductCells(metadata.value, form.attributes))
const entryGrid = computed(() => toGrid([{ key: 'entry', ...metadata.value, qty: form.qty, attributes: form.attributes }], metadata.value?.size_types ?? {}))
const baseBoxes = computed(() => getBaseBoxes(form.qty))
const quantityLabel = computed(() => getQuantityLabel(props.uom))

function reset() {
	product.value = props.initialItem?.product ?? ""
	metadata.value = null
	Object.assign(form, { qty: {}, attributes: {}, multiplier: 1, comment: "", lot: props.initialItem?.lot ?? "" })
}

async function loadProduct(name) {
	const sequence = ++loadSequence
	metadata.value = null
	if (!name) {
		isLoading.value = false
		return
	}
	isLoading.value = true
	try {
		const data = await props.getProduct(name)
		if (sequence !== loadSequence) return
		const initial = props.initialItem?.product === name ? props.initialItem : null
		metadata.value = data
		form.attributes = Object.fromEntries(Object.entries(data.attribute_values ?? {}).map(([key, values]) => [key, initial?.attributes?.[key] ?? (values.length === 1 ? values[0] : "")]))
		form.qty = Object.fromEntries(getProductCells(data, form.attributes).map((cell) => [cell.label, Number(initial?.qty?.[cell.label] || 0)]))
		form.multiplier = Number(initial?.multiplier || 1)
		form.comment = initial?.comment || ""
	} catch (error) {
		if (sequence === loadSequence) toast.error("Item load failed", error?.message || "Unable to load item details")
	} finally {
		if (sequence === loadSequence) isLoading.value = false
	}
}

function focusField(field) {
	const element = root.value?.querySelector(`[data-field="${CSS.escape(field)}"]`)
	element?.focus()
}

function save() {
	if (!metadata.value) return
	for (const key of Object.keys(metadata.value.attribute_values ?? {})) {
		if (!form.attributes[key]) return toast.warn("Attribute required", `Select ${key}.`)
	}
	const invalid = validateItem({ cells: cells.value, qty: form.qty, multiplier: form.multiplier })
	if (invalid) {
		const [field, title, message] = invalid
		toast.warn(title, message)
		focusField(field)
		return
	}
	const qty = Object.fromEntries(Object.entries(form.qty).filter(([, value]) => Number(value) > 0).map(([key, value]) => [key, Number(value)]))
	emit("save", {
		...(props.initialItem ?? {}),
		key: props.initialItem?.key ?? `new-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
		product: metadata.value.product,
		product_name: metadata.value.product_name,
		size_type: metadata.value.size_type,
		size_types: metadata.value.size_types,
		attributes: { ...form.attributes },
		primary_attribute: metadata.value.primary_attribute,
		primary_attribute_values: metadata.value.primary_attribute_values,
		available_values: cells.value.map((cell) => cell.label),
		uom: props.initialItem?.uom ?? props.uom,
		qty,
		multiplier: Number(form.multiplier),
		comment: form.comment,
		...(props.showLot && { lot: form.lot }),
	})
	open.value = false
}

watch(open, (isOpen) => {
	if (!isOpen) return
	reset()
	if (product.value) loadProduct(product.value)
}, { immediate: true })

watch(product, (name, previous) => {
	if (open.value && name !== previous && name !== props.initialItem?.product) loadProduct(name)
})

watch(cells, (values) => {
	form.qty = Object.fromEntries(values.map((cell) => [cell.label, form.qty[cell.label] ?? 0]))
})
const numberInput = "h-control w-20 rounded-sm border border-outline-gray-2 bg-surface-cards px-1 text-center text-sm"

</script>

<template>
	<Dialog v-model:open="open" :title="initialItem ? 'Edit Order Item' : 'Add Order Item'" size="lg">
		<div ref="root" class="relative grid gap-3 md:grid-cols-2" data-order-item-dialog>
			<div v-if="isLoading" class="absolute inset-0 z-10 grid place-items-center bg-surface-modal/80" role="status">
				<span class="inline-flex items-center gap-2 text-sm text-ink-gray-6"><Spinner :size="16" />Loading item configuration…</span>
			</div>
			<Select v-if="!initialItem && allowedItems.length" v-model="product" label="Item" placeholder="Select item" :options="allowedItems" />
			<LinkInput v-else-if="!initialItem" v-model="product" label="Item" doctype="Item" :search="search" />
			<div v-else class="rounded-md border border-outline-gray-2 bg-surface-gray-1 p-3">
				<p class="text-2xs text-ink-gray-5">Item</p>
				<p class="text-sm font-semibold text-ink-gray-9">{{ initialItem.product_name }}</p>
			</div>

			<div v-if="metadata" class="grid gap-3 md:col-span-2">
				<div class="flex flex-wrap gap-3"><Select v-for="(values, attribute) in visibleAttributes" :key="attribute" v-model="form.attributes[attribute]" :label="attribute" :options="values" placeholder="Select" /></div>
				<ItemSizeGrid :grid="entryGrid" :sortable="false" :quantity-label="quantityLabel" editable compact @quantity-change="({ label, value }) => form.qty[label] = value" />
				<LinkInput v-if="showLot" v-model="form.lot" label="Lot" doctype="SD YRP Lot" class="max-w-72" />
				<label v-if="hasMultiplier" class="flex items-center gap-2 text-sm">Multiplier <input v-model.number="form.multiplier" type="number" min="1" step="1" data-field="multiplier" :class="numberInput" /></label>
				<p class="text-sm" data-base-boxes>{{ quantityLabel }}: {{ baseBoxes }} · Total: {{ baseBoxes * Number(form.multiplier || 1) }}</p>
			</div>

			<div v-if="metadata" class="md:col-span-2">
				<Textarea v-if="hasComments" v-model="form.comment" label="Comment" rows="3" />
			</div>
		</div>
		<template #footer>
			<Button variant="outline" @click="open = false">Cancel</Button>
			<Button variant="solid" :loading="isLoading" :disabled="!metadata" @click="save">
				{{ initialItem ? "Update Item" : "Add Item" }}
			</Button>
		</template>
	</Dialog>
</template>
