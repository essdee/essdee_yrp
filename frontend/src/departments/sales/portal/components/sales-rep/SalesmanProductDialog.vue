<script setup>
import { computed, reactive, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { getSalesmanProduct, salesmanProductAction, saveSalesmanProduct, searchSalesPersons } from "@/api/sales-rep"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
import OrderItemsEditor from "@/components/orders/OrderItemsEditor.vue"
import { formatCurrency, formatDate } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { shiftToday } from "@/config/reports/dates"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { fromSalesRouteName } from "@/router/sales-route-names"
import { productDraft, productStatus } from "./salesman-product"

/** Fusion's Salesman Product detail (verify, dispatch, receive, revert, cancel) and create dialog. */
const emit = defineEmits(["changed"])
const route = useRoute()
const router = useRouter()
const { name, close: closeDocument } = useRouteDocument()
const mode = ref("")
const creating = computed(() => fromSalesRouteName(route.name) === "salesman-product-new" || Boolean(mode.value))
const title = computed(() => mode.value ? `${mode.value === "edit" ? "Edit" : "Duplicate"} Salesman Product ${name.value}` : creating.value ? "Create Salesman Product" : `Salesman Product ${name.value}`)
const open = computed({ get: () => true, set: (value) => !value && close() })
const detail = ref(null)
const error = ref("")
const busy = ref(false)
const dispatchOpen = ref(false)
const courier = reactive({ courier_provider: "", courier_number: "" })
const form = reactive({ target_type: "Sales Person", sales_person: "", customer: "", sales_partner: "", posting_date: shiftToday(), product_type: "Sample", price_list: "", remarks: "", items: [] })
const TARGET_FIELDS = { "Sales Person": "sales_person", Customer: "customer", "Sales Partner": "sales_partner" }
const QUANTITY_SETS = [{ key: "qty", label: "Issued" }, { key: "returned", label: "Returned" }, { key: "balance", label: "Balance" }]
const sizeTypes = ref({})

const doc = computed(() => detail.value?.doc)
const recipient = computed(() => doc.value && (doc.value.sales_person_name || doc.value.customer || doc.value.sales_partner || doc.value.sales_person))
const fields = computed(() => [
	["Target Type", doc.value.target_type],
	["Recipient", recipient.value],
	["Date", formatDate(doc.value.posting_date)],
	["Type", doc.value.product_type || "—"],
	["Status", productStatus(doc.value.status)],
	["Pieces", doc.value.total_pieces],
	["Returned", doc.value.total_returned_pieces],
	["Distributor Value", formatCurrency(doc.value.total_distributor_value)],
	["Courier", doc.value.courier_number ? `${doc.value.courier_provider || ""} ${doc.value.courier_number}`.trim() : "—"],
])

function close(saved = "") {
	if (mode.value) { mode.value = ""; error.value = ""; return }
	if (creating.value) return router.replace({ name: "sales-representative", query: { tab: "salesman_products" } })
	if (saved) return router.replace({ name: route.name, params: { name: saved }, query: route.query })
	return closeDocument()
}

async function load() {
	mode.value = ""
	detail.value = null
	error.value = ""
	if (creating.value || !name.value) return
	try {
		detail.value = await getSalesmanProduct(name.value)
	} catch (e) {
		error.value = e.message
	}
}

async function run(task) {
	busy.value = true
	error.value = ""
	try {
		await task()
		emit("changed")
	} catch (e) {
		error.value = e.message
	} finally {
		busy.value = false
	}
}

function create() {
	return run(async () => {
		const saved = await saveSalesmanProduct(form, mode.value === "edit" ? name.value : undefined)
		mode.value = ""
		detail.value = saved
		router.replace({ name: "salesman-products-detail", params: { name: saved.doc.name }, query: { tab: "salesman_products" } })
	})
}

function openDraft(action) {
	Object.assign(form, productDraft(detail.value))
	sizeTypes.value = detail.value.grid.size_types
	error.value = ""
	mode.value = action
}

function act(action, values = {}) {
	return run(async () => {
		detail.value = await salesmanProductAction(name.value, action, values)
		dispatchOpen.value = false
	})
}

function cancelProduct() {
	const reason = window.prompt("Reason for cancelling this salesman product")
	if (reason) act("cancel", { cancel_reason: reason })
}

watch(name, load, { immediate: true })
</script>

<template>
	<Dialog v-model:open="open" :title="title" icon="package" size="xl">
		<p v-if="error" role="alert" class="mb-3 rounded-lg border border-outline-red-2 bg-surface-red-1 p-3 text-sm text-ink-red-4">{{ error }}</p>
		<div v-if="creating" class="space-y-4">
			<div class="grid gap-3 sm:grid-cols-3">
				<Select v-model="form.target_type" label="Target Type" :options="Object.keys(TARGET_FIELDS)" />
				<LinkInput v-if="form.target_type === 'Sales Person'" v-model="form.sales_person" label="Sales Person" doctype="Sales Person" :search="searchSalesPersons" required />
				<LinkInput v-else v-model="form[TARGET_FIELDS[form.target_type]]" :label="form.target_type" :doctype="form.target_type" required />
				<Input v-model="form.posting_date" type="date" label="Date" />
				<Select v-model="form.product_type" label="Product Type" :options="['Sample', 'Gift', 'Non-returnable']" />
				<LinkInput v-model="form.price_list" label="Price List" doctype="Price List" :filters="{ selling: 1, enabled: 1 }" />
			</div>
			<Textarea v-model="form.remarks" label="Remarks" required />
			<OrderItemsEditor v-model="form.items" v-model:size-types="sizeTypes" title="Products" uom="Pieces" :has-multiplier="false" :has-comments="false" />
		</div>
		<p v-else-if="!detail && !error" role="status" class="py-10 text-center text-sm text-ink-gray-5">Loading salesman product details…</p>
		<div v-else-if="detail" class="space-y-4">
			<div class="grid grid-cols-2 gap-3 rounded-xl border border-outline-gray-2 bg-surface-gray-1 p-3 sm:grid-cols-5">
				<div v-for="[label, value] in fields" :key="label" class="min-w-0">
					<p class="text-xs text-ink-gray-5">{{ label }}</p>
					<p class="truncate text-sm font-semibold text-ink-gray-9">{{ value }}</p>
				</div>
				<div class="col-span-2 min-w-0 sm:col-span-5">
					<p class="text-xs text-ink-gray-5">Remarks</p>
					<p class="text-sm whitespace-pre-wrap text-ink-gray-8">{{ doc.remarks || "—" }}</p>
				</div>
			</div>
			<div class="flex items-center justify-between">
				<h3 class="text-sm font-semibold text-ink-gray-9">Products</h3>
				<span class="text-xs text-ink-gray-5">{{ detail.grid.groups.length }} items · {{ doc.total_pieces }} pieces</span>
			</div>
			<ItemSizeGrid :grid="detail.grid" :row-sets="QUANTITY_SETS" :header-types="Object.keys(detail.grid.size_types)" quantity-label="Total Pieces" compact />
		</div>
		<template #footer>
			<Button v-if="creating" variant="outline" :disabled="busy" @click="close()">Cancel</Button>
			<Button v-if="creating" variant="solid" :loading="busy" @click="create">{{ mode === "edit" ? "Update Draft" : "Save Draft" }}</Button>
			<template v-if="!creating && detail">
				<Button v-if="doc.status === 'Draft' && detail.actions.create" variant="outline" :disabled="busy" @click="openDraft('edit')">Edit Draft</Button>
				<Button v-if="detail.actions.create" variant="outline" :disabled="busy" @click="openDraft('duplicate')">Duplicate</Button>
				<Button v-if="doc.status === 'Draft' && detail.actions.verify" variant="solid" :loading="busy" @click="act('verify')">Verify</Button>
				<Button v-if="['Draft', 'Verified'].includes(doc.status) && detail.actions.cancel" variant="danger-outline" :loading="busy" @click="cancelProduct">Cancel</Button>
				<Button v-if="doc.status === 'Verified' && detail.actions.dispatch" variant="solid" :loading="busy" @click="dispatchOpen = true"><Icon name="truck" :size="14" />Dispatch</Button>
				<Button v-if="doc.status === 'Dispatched' && detail.actions.receive" variant="solid" :loading="busy" @click="act('receive')">Mark Received</Button>
				<Button v-if="doc.status === 'Delivered' && detail.actions.revert" variant="outline" :loading="busy" @click="act('revert')"><Icon name="rotateCcw" :size="14" />Revert Received</Button>
			</template>
		</template>
	</Dialog>
	<Dialog v-model:open="dispatchOpen" title="Dispatch Products" size="sm">
		<div class="space-y-3">
			<Input v-model="courier.courier_provider" label="Courier Provider" required />
			<Input v-model="courier.courier_number" label="Courier Number" required />
		</div>
		<template #footer><Button variant="solid" :loading="busy" :disabled="!courier.courier_provider || !courier.courier_number" @click="act('dispatch', courier)">Dispatch</Button></template>
	</Dialog>
</template>
