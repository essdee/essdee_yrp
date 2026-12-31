<script setup>
import { isDisplayAttribute } from "@/utils/item-attributes"
import { computed, reactive, ref, watch } from "vue"
import { onBeforeRouteLeave, useRoute, useRouter } from "vue-router"
import { createTemplate, getMasterTemplate, getTemplate, updateTemplate, updateTemplateCategorization } from "@/api/masters"
import { formatNumber } from "@/components/list/format"
import { fromTemplate, getPayload, getPiecesPerCarton, hasTemplateChanges, newTemplateForm, validateTemplate } from "@/components/masters/templates/template"
import PageHeader from "@/components/layout/PageHeader.vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import MultiLinkInput from "@/components/ui/MultiLinkInput.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { fromSalesRouteName } from "@/router/sales-route-names"
import { useToastStore } from "@/stores/toast"

/** New sales Item template from a YRP Item Master Template, or edit of the fields the server allows. */
const route = useRoute()
const router = useRouter()
const toast = useToastStore()
const form = reactive(newTemplateForm())
const baseline = ref(newTemplateForm())
const loaded = ref(null)
const master = ref(null)
const tags = ref([])
const tagsDirty = computed(() => JSON.stringify(tags.value) !== JSON.stringify(loaded.value?.tags ?? []))
const isLoading = ref(false)
const isSaving = ref(false)

const isNew = computed(() => fromSalesRouteName(route.name) === "template-new")
const title = computed(() => (isNew.value ? "New Item" : loaded.value?.item_name || route.params.name))
const payload = computed(() => getPayload(form, baseline.value, isNew.value))
const isDirty = computed(() => hasTemplateChanges(form, baseline.value, isNew.value) || tagsDirty.value)
const piecesPerCarton = computed(() => getPiecesPerCarton(form))
const card = "rounded-lg border border-outline-gray-2 bg-surface-cards p-4"

async function load() {
	if (isNew.value) return
	isLoading.value = true
	try {
		loaded.value = await getTemplate(route.params.name)
		tags.value = [...loaded.value.tags]
		Object.assign(form, fromTemplate(loaded.value))
		baseline.value = fromTemplate(loaded.value)
	} catch {
		router.replace({ name: "masters", query: { tab: "items" } }) // the call has shown its toast
	} finally {
		isLoading.value = false
	}
}

watch(() => route.params.name, load, { immediate: true })

/** The Master Template preview: what the server copies onto the new Item. */
watch(
	() => form.yrp_item_master_template,
	async (name) => {
		master.value = null
		if (!name) return
		try {
			master.value = await getMasterTemplate(name)
		} catch {
			form.yrp_item_master_template = "" // the call has shown its toast
		}
	},
)

async function save() {
	const problem = validateTemplate(form, isNew.value)
	if (problem) return toast.show({ title: problem, tone: "warning" })
	isSaving.value = true
	try {
		let saved = isNew.value ? await createTemplate(payload.value) : Object.keys(payload.value).length ? await updateTemplate(loaded.value.name, payload.value, loaded.value.modified) : loaded.value
		loaded.value = saved
		baseline.value = { ...form }
		if (tagsDirty.value) saved = await updateTemplateCategorization(saved.name, saved.modified, { tags: tags.value })
		loaded.value = saved
		toast.show({ title: isNew.value ? `Item created with ${saved.variants.length} variants` : "Item saved", tone: "success" })
		await router.push({ name: "products-detail", params: { name: saved.name } })
	} catch {
		// the call has shown its toast
	} finally {
		isSaving.value = false
	}
}

onBeforeRouteLeave(() => !isDirty.value || window.confirm("You have unsaved changes. Leave without saving?"))
</script>

<template>
	<section class="flex min-h-full flex-col" data-template-form>
		<PageHeader :title="title" back-label="Back to items" @back="router.push({ name: 'masters', query: { tab: 'items' } })">
			<template #subtitle><p class="truncate text-xs text-ink-gray-5">Masters · Items</p></template>
			<template #actions>
				<Button variant="solid" :loading="isSaving" :disabled="isLoading || !isDirty" @click="save"><Icon name="save" :size="14" />Save</Button>
			</template>
		</PageHeader>

		<div v-if="isLoading" class="grid flex-1 place-items-center py-16"><Spinner :size="24" class="text-accent" /></div>
		<div v-else class="flex-1 bg-surface-gray-1 p-3">
			<fieldset class="mx-auto grid w-full max-w-5xl min-w-0 gap-3" :disabled="isSaving">
				<section v-if="isNew" :class="card" data-section="master-template">
					<h2 class="mb-3 text-base font-semibold text-ink-gray-9">Master Template</h2>
					<LinkInput v-model="form.yrp_item_master_template" doctype="YRP Item Master Template" label="YRP Item Master Template" required />
					<dl v-if="master" class="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 rounded-lg bg-surface-gray-1 p-3 md:grid-cols-4" data-master-preview>
						<div><dt class="text-xs text-ink-gray-5">Stock UOM</dt><dd class="text-ink-gray-9">{{ master.stock_uom || "-" }}</dd></div>
						<div><dt class="text-xs text-ink-gray-5">Attributes</dt><dd class="text-ink-gray-9">{{ master.attributes.filter(isDisplayAttribute).join(", ") || "-" }}</dd></div>
						<div><dt class="text-xs text-ink-gray-5">Item Type</dt><dd class="text-ink-gray-9">{{ master.item_type || "-" }}</dd></div>
						<div><dt class="text-xs text-ink-gray-5">Free Item</dt><dd class="text-ink-gray-9">{{ master.is_free ? "Yes" : "No" }}</dd></div>
						<div v-for="row in master.categories" :key="row.category">
							<dt class="text-xs text-ink-gray-5">{{ row.category }}</dt><dd class="text-ink-gray-9">{{ row.value || "-" }}</dd>
						</div>
					</dl>
					<p class="mt-2 text-xs text-ink-gray-5">The new item takes its units, attributes, classification and taxes from this template once, when it is created.</p>
				</section>
				<section :class="card" data-section="item">
					<h2 class="mb-3 text-base font-semibold text-ink-gray-9">Item</h2>
					<div class="grid gap-3 md:grid-cols-2">
						<Input v-model="form.item_name" label="Item Name" required />
						<Input v-model="form.custom_display_name" label="Display Name" />
						<Input v-if="!isNew" v-model="form.custom_name1" label="Short Name" />
						<LinkInput v-model="form.item_group" doctype="Item Group" label="Item Group" query-key="leaf" required />
						<LinkInput v-model="form.custom_brand1" doctype="Brand" label="Brand" />
						<LinkInput v-model="form.gst_hsn_code" doctype="GST HSN Code" label="HSN Code" />
					</div>
				</section>
				<section :class="card" data-section="packing">
					<h2 class="mb-3 text-base font-semibold text-ink-gray-9">Sizes and packing</h2>
					<div class="grid gap-3 md:grid-cols-4">
						<LinkInput v-model="form.custom_size_range" doctype="SD YRP FG Item Size Range" label="Size Range" required class="md:col-span-2" />
						<Input v-model.number="form.custom_pieces_per_box" label="Pieces per Box" type="number" min="1" required />
						<Input v-model.number="form.custom_box_per_carton" label="Boxes per Carton" type="number" min="1" required />
					</div>
					<p class="mt-2 text-sm text-ink-gray-6">Pieces per carton: <span class="font-semibold tabular-nums">{{ formatNumber(piecesPerCarton) }}</span></p>
					<p v-if="!isNew" class="mt-1 text-xs text-ink-gray-5">A new size range must keep every current size; new sizes add variants, none are removed.</p>
				</section>
				<section v-if="!isNew" :class="card" data-section="tags">
					<MultiLinkInput v-if="loaded?.permissions.can_edit" v-model="tags" doctype="Tag" label="Tags" />
					<p v-else>Tags: {{ tags.join(", ") || "None" }}</p>
				</section>
				<section v-if="!isNew" :class="card" data-section="status">
					<h2 class="mb-3 text-base font-semibold text-ink-gray-9">Status</h2>
					<div class="flex flex-wrap gap-6">
						<label class="flex items-center gap-2 text-sm text-ink-gray-8">
							<input v-model="form.custom_deprecated" type="checkbox" :true-value="1" :false-value="0" class="checkbox" />Deprecated
						</label>
						<label class="flex items-center gap-2 text-sm text-ink-gray-8">
							<input v-model="form.disabled" type="checkbox" :true-value="1" :false-value="0" class="checkbox" />Disabled
						</label>
					</div>
				</section>
			</fieldset>
		</div>
	</section>
</template>
