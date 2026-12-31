<script setup>
import { computed, onBeforeUnmount, onMounted, reactive, ref } from "vue"
import { useRoute, useRouter } from "vue-router"
import { getFabricBill, saveFabricBill, searchProcesses, searchSuppliers, uploadFabricBillImage } from "@/api/fabric-bills"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import MultiLinkInput from "@/components/ui/MultiLinkInput.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import FabricBillImagePicker from "./FabricBillImagePicker.vue"
import { addImageFiles, getSaveValues, isBillEditable } from "./fabric-bills"

/** Create a Fabric Bill on `fabric-bills/create`, or edit an Unclosed one on `fabric-bills/:name/edit`. */
const emit = defineEmits(["changed"])
const route = useRoute()
const router = useRouter()
const name = computed(() => String(route.params.name ?? ""))
const bill = ref(null)
const form = reactive({ lots: [], process: "", supplier: "", images: [], comments: "" })
/** Supplier names by ID, from the loaded bill and the picker's results, shown under the picker. */
const supplierNames = reactive({})
const supplierName = computed(() => (form.supplier && supplierNames[form.supplier]) || "")

async function findSuppliers(txt, options) {
	const rows = await searchSuppliers(txt, options)
	for (const row of rows ?? []) supplierNames[row.value] = row.label
	return rows ?? []
}
const newFiles = ref([])
const previews = ref([])
const isLoading = ref(false)
const isSaving = ref(false)
const error = ref("")
const editable = computed(() => isBillEditable(bill.value))
const imageCount = computed(() => form.images.length + newFiles.value.length)
const open = computed({ get: () => true, set: (value) => !value && close() })

function close() {
	if (name.value) router.replace({ name: "fabric-bill-detail", params: { name: name.value }, query: route.query })
	else router.replace({ name: "fabric-bills", query: route.query })
}

function setPreviews() {
	previews.value.forEach((url) => URL.revokeObjectURL(url))
	previews.value = newFiles.value.map((file) => URL.createObjectURL(file))
}

function pick(files) {
	newFiles.value = addImageFiles(newFiles.value, files)
	setPreviews()
}

function removeNew(index) {
	newFiles.value = newFiles.value.filter((_, position) => position !== index)
	setPreviews()
}

async function load() {
	if (!name.value) return
	isLoading.value = true
	try {
		bill.value = await getFabricBill(name.value)
		if (bill.value.supplier) supplierNames[bill.value.supplier] = bill.value.supplier_name || bill.value.supplier
		const values = getSaveValues(bill.value)
		Object.assign(form, { lots: values.lots, process: values.processName, supplier: values.supplier, images: values.images, comments: values.comments })
	} catch (failure) {
		error.value = failure?.message || "Unable to load the fabric bill."
	} finally {
		isLoading.value = false
	}
}

async function save() {
	isSaving.value = true
	error.value = ""
	try {
		const uploaded = []
		for (const file of newFiles.value) uploaded.push(await uploadFabricBillImage(file, name.value))
		const saved = await saveFabricBill({ name: name.value, lots: form.lots, processName: form.process, supplier: form.supplier, images: [...form.images, ...uploaded], comments: form.comments })
		emit("changed")
		router.replace({ name: "fabric-bill-detail", params: { name: saved.name }, query: route.query })
	} catch (failure) {
		error.value = failure?.message || "Unable to save the fabric bill."
	} finally {
		isSaving.value = false
	}
}

onMounted(load)
onBeforeUnmount(() => previews.value.forEach((url) => URL.revokeObjectURL(url)))
</script>

<template>
	<Dialog v-model:open="open" :title="name ? `Edit ${name}` : 'New Fabric Bill'" icon="receipt" size="form">
		<div v-if="isLoading" class="flex justify-center py-10"><Spinner :size="20" /></div>
		<p v-else-if="!editable" role="alert" class="m-4 rounded-lg bg-surface-gray-2 p-3 text-sm text-ink-gray-7">{{ error || "A Closed Fabric Bill cannot be edited." }}</p>
		<div v-else class="flex flex-col gap-4 p-4" data-fabric-bill-form>
			<MultiLinkInput v-model="form.lots" doctype="SD YRP Lot" label="Lots" placeholder="Search lots" />
			<LinkInput v-model="form.process" doctype="YRP Process" label="Process" placeholder="Search process" :search="searchProcesses" />
			<div class="flex flex-col gap-1">
				<LinkInput v-model="form.supplier" doctype="Supplier" label="Supplier" placeholder="Search supplier" :search="findSuppliers" />
				<span v-if="supplierName && supplierName !== form.supplier" class="text-xs text-ink-gray-6" data-fabric-bill-supplier-name>{{ supplierName }}</span>
			</div>

			<section class="flex flex-col gap-2">
				<div class="flex items-center justify-between">
					<span class="text-[13px] font-medium text-ink-gray-5">Images</span>
					<span class="text-xs text-ink-gray-5" data-fabric-bill-image-count>{{ imageCount }} selected</span>
				</div>
				<FabricBillImagePicker @pick="pick" />
				<ul v-if="imageCount" class="grid grid-cols-3 gap-2">
					<li v-for="url in form.images" :key="url" class="relative aspect-square overflow-hidden rounded-lg bg-surface-gray-2">
						<img :src="url" alt="Bill image" class="size-full object-cover" />
						<button type="button" class="absolute top-1 right-1 grid size-8 place-items-center rounded-full bg-black/60 text-white" aria-label="Remove image" @click="form.images = form.images.filter((image) => image !== url)"><Icon name="close" :size="14" /></button>
					</li>
					<li v-for="(url, index) in previews" :key="url" class="relative aspect-square overflow-hidden rounded-lg bg-surface-gray-2">
						<img :src="url" alt="New image" class="size-full object-cover" />
						<button type="button" class="absolute top-1 right-1 grid size-8 place-items-center rounded-full bg-black/60 text-white" aria-label="Remove image" @click="removeNew(index)"><Icon name="close" :size="14" /></button>
					</li>
				</ul>
			</section>

			<Textarea v-model="form.comments" label="Comments" rows="3" data-fabric-bill-comments />
			<p v-if="error" role="alert" class="rounded-lg border border-outline-red-2 bg-surface-red-1 p-3 text-sm text-ink-red-4">{{ error }}</p>
		</div>
		<template #footer>
			<Button class="min-h-11 flex-1 sm:flex-none" @click="close">Cancel</Button>
			<Button v-if="editable && !isLoading" variant="solid" class="min-h-11 flex-1 sm:flex-none" :loading="isSaving" :disabled="isSaving" data-fabric-bill-save @click="save">
				{{ name ? "Save" : "Create bill" }}
			</Button>
		</template>
	</Dialog>
</template>
