<script setup>
import { computed, reactive, ref, watch } from "vue"
import { useRouter } from "vue-router"
import { getSourceStockEntry, saveStockEntry } from "@/api/stock"
import { getOrderProduct } from "@/api/orders"
import IconButton from "@/components/common/IconButton.vue"
import PageHeader from "@/components/layout/PageHeader.vue"
import { getProductCells } from "@/components/orders/editor"
import OrderItemsEditor from "@/components/orders/OrderItemsEditor.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { useToastStore } from "@/stores/toast"
import { getSourceChanges, newStockEntryForm, validateStockEntry } from "./stock"

/** Fusion StockEntryEditorView: a new FG stock entry, received from a supplier or consumed for a customer. */
const router = useRouter()
const toast = useToastStore()
const form = reactive(newStockEntryForm())
const baseline = JSON.stringify(form)
const sizeTypes = ref({})
const source = ref(null)
const pendingSource = ref("")
const sourceFieldKey = ref(0)
const isSaving = ref(false)
const isReplaceOpen = ref(false)
const isChangedOpen = ref(false)

const isDirty = computed(() => JSON.stringify(form) !== baseline)
const sourceChanges = computed(() => getSourceChanges(form, source.value))
const card = "rounded-md border border-outline-gray-2 bg-surface-cards p-3"

watch(() => form.consumed, (consumed) => (consumed ? (form.supplier = "") : (form.customer = "")))

function selectSource(name) {
	if (!name) {
		form.source_entry = ""
		source.value = null
		return
	}
	if (form.items.length && name !== form.source_entry) {
		pendingSource.value = name
		isReplaceOpen.value = true
		return
	}
	loadSource(name)
}

/** Source rows become editor lines with their lot; each product's sizes come from its catalogue entry. */
async function loadSource(name) {
	isReplaceOpen.value = false
	isSaving.value = true
	try {
		const loaded = await getSourceStockEntry(name)
		const products = await Promise.all([...new Set(loaded.items.map((line) => line.product))].map(getOrderProduct))
		for (const product of products) Object.assign(sizeTypes.value, product.size_types)
		const byName = Object.fromEntries(products.map((product) => [product.product, product]))
		const items = loaded.items.map((line) => ({ ...line, available_values: getProductCells(byName[line.product], line.attributes).map((cell) => cell.label) }))
		Object.assign(form, { source_entry: name, supplier: loaded.supplier || "", warehouse: loaded.warehouse || "", items })
		source.value = JSON.parse(JSON.stringify({ ...loaded, items }))
	} catch (error) {
		toast.error("Source stock entry failed", error?.message || "Unable to load the source stock entry.")
	} finally {
		isSaving.value = false
	}
}

function cancelReplace() {
	pendingSource.value = ""
	isReplaceOpen.value = false
	sourceFieldKey.value += 1
}

function save() {
	const invalid = validateStockEntry(form)
	if (invalid) return toast.warn("Stock entry incomplete", invalid)
	if (sourceChanges.value.length) {
		isChangedOpen.value = true
		return
	}
	persist()
}

async function persist() {
	isChangedOpen.value = false
	isSaving.value = true
	try {
		const entry = await saveStockEntry(form)
		toast.success("Stock entry created", entry.name)
		await router.replace({ name: "stock-entries-detail", params: { name: entry.name }, query: { tab: "entries" } })
	} catch (error) {
		toast.error("Stock entry creation failed", error?.message || "Unable to create the stock entry.")
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<section class="flex min-h-full flex-col" data-stock-entry-editor>
		<PageHeader title="New Stock Entry" back-label="Back to stock" @back="router.push({ name: 'stock' })">
			<template #actions>
				<IconButton icon="save" label="Save" variant="solid" :loading="isSaving" :disabled="!isDirty" @click="save" />
			</template>
		</PageHeader>

		<div class="flex-1 bg-surface-gray-1 p-3 sm:p-4">
			<div class="mx-auto grid max-w-7xl gap-3">
				<section :class="card">
					<div class="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
						<Input v-model="form.posting_date" label="Stock Entry Date" type="date" required />
						<Input v-model="form.dc_number" label="D.C. Number" />
						<LinkInput
							:key="sourceFieldKey"
							:model-value="form.source_entry"
							label="Source Stock Entry"
							doctype="YRP Stock Entry"
							query-key="fg_dispatch"
							@update:model-value="selectSource"
						/>
						<label class="flex items-center gap-2 self-end pb-2 text-sm text-ink-gray-8">
							<input v-model="form.consumed" type="checkbox" class="size-4 accent-(--surface-gray-7)" data-field="consumed" />
							Is Consumed
						</label>
					</div>
					<div class="mt-3 grid gap-3 md:grid-cols-3">
						<LinkInput v-if="!form.consumed" v-model="form.supplier" label="Supplier" doctype="Supplier" required />
						<LinkInput v-else v-model="form.customer" label="Customer" doctype="Customer" required />
						<Input v-model="form.received_by" label="Received By" />
						<LinkInput v-model="form.warehouse" label="Warehouse" doctype="Warehouse" query-key="leaf" required />
					</div>
				</section>

				<OrderItemsEditor v-model="form.items" v-model:size-types="sizeTypes" uom="Box" :has-multiplier="false" :has-comments="false" show-lot />

				<section :class="card">
					<Textarea v-model="form.comments" label="Comments" :required="form.consumed" rows="4" />
				</section>
			</div>
		</div>

		<Dialog v-model:open="isReplaceOpen" title="Replace Loaded Items" size="sm" @update:open="(open) => !open && cancelReplace()">
			<p class="text-sm text-ink-gray-8">Replace the existing stock items with the selected source stock entry?</p>
			<template #footer>
				<Button variant="ghost" @click="cancelReplace">Cancel</Button>
				<Button variant="solid" @click="loadSource(pendingSource)">Replace</Button>
			</template>
		</Dialog>
		<Dialog v-model:open="isChangedOpen" title="Source Details Changed" size="sm">
			<p class="text-sm text-ink-gray-8">The loaded source details changed: {{ sourceChanges.join("; ") }}. Continue and submit?</p>
			<template #footer>
				<Button variant="ghost" @click="isChangedOpen = false">Cancel</Button>
				<Button variant="solid" :loading="isSaving" @click="persist">Submit</Button>
			</template>
		</Dialog>
	</section>
</template>
