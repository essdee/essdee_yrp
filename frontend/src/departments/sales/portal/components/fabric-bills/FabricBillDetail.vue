<script setup>
import { computed, onMounted, ref } from "vue"
import { RouterLink, useRoute, useRouter } from "vue-router"
import { addFabricBillImages, getFabricBill, saveFabricBill, uploadFabricBillImage } from "@/api/fabric-bills"
import { formatDate } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Spinner from "@/components/ui/Spinner.vue"
import Textarea from "@/components/ui/Textarea.vue"
import FabricBillImagePicker from "./FabricBillImagePicker.vue"
import { getSaveValues, getSupplierLabel, isBillEditable } from "./fabric-bills"

/** One bill on `fabric-bills/:name`: facts, images and comments; an Unclosed bill takes more images and comment edits. */
const emit = defineEmits(["changed"])
const route = useRoute()
const router = useRouter()
const name = computed(() => String(route.params.name ?? ""))
const bill = ref(null)
const comments = ref("")
const isLoading = ref(true)
const isAdding = ref(false)
const isSavingComments = ref(false)
const error = ref("")
const editable = computed(() => isBillEditable(bill.value))
const commentsChanged = computed(() => (comments.value ?? "") !== (bill.value?.comments ?? ""))
const open = computed({ get: () => true, set: (value) => !value && router.replace({ name: "fabric-bills", query: route.query }) })

function setBill(value) {
	bill.value = value
	comments.value = value?.comments ?? ""
}

async function load() {
	isLoading.value = true
	try {
		setBill(await getFabricBill(name.value))
	} catch (failure) {
		error.value = failure?.message || "Unable to load the fabric bill."
	} finally {
		isLoading.value = false
	}
}

async function addImages(files) {
	isAdding.value = true
	error.value = ""
	try {
		const urls = []
		for (const file of files) urls.push(await uploadFabricBillImage(file, name.value))
		const typed = comments.value
		setBill(await addFabricBillImages(name.value, urls))
		comments.value = typed
		emit("changed")
	} catch (failure) {
		error.value = failure?.message || "Unable to add the images."
	} finally {
		isAdding.value = false
	}
}

async function saveComments() {
	isSavingComments.value = true
	error.value = ""
	try {
		setBill(await saveFabricBill(getSaveValues(bill.value, { comments: comments.value })))
		emit("changed")
	} catch (failure) {
		error.value = failure?.message || "Unable to save the comments."
	} finally {
		isSavingComments.value = false
	}
}

onMounted(load)
</script>

<template>
	<Dialog v-model:open="open" :title="name" icon="receipt" size="full">
		<div v-if="isLoading" class="flex justify-center py-10"><Spinner :size="20" /></div>
		<div v-else-if="bill" class="flex flex-col gap-4 p-4" :data-fabric-bill-detail="bill.status">
			<div class="flex flex-wrap items-center gap-2 text-sm">
				<span class="rounded-full px-2.5 py-0.5 text-xs font-medium" :class="bill.status === 'Closed' ? 'bg-surface-green-1 text-ink-green-3' : 'bg-surface-amber-1 text-ink-amber-3'" data-fabric-bill-status>{{ bill.status }}</span>
				<span class="text-xs text-ink-gray-5">{{ formatDate(String(bill.creation ?? "").slice(0, 10)) }}</span>
			</div>

			<dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-2 rounded-xl border border-outline-gray-1 p-3 text-sm">
				<dt class="text-ink-gray-5">Lots</dt><dd class="break-words text-ink-gray-9">{{ (bill.lots ?? []).join(", ") || "—" }}</dd>
				<dt class="text-ink-gray-5">Process</dt><dd class="text-ink-gray-9">{{ bill.process_name || "—" }}</dd>
				<dt class="text-ink-gray-5">Supplier</dt><dd class="break-words text-ink-gray-9" data-fabric-bill-supplier>{{ getSupplierLabel(bill) || "—" }}<span v-if="bill.supplier_name && bill.supplier_name !== bill.supplier" class="block text-xs text-ink-gray-5">{{ bill.supplier }}</span></dd>
				<template v-if="bill.work_order">
					<dt class="text-ink-gray-5">Work Order</dt>
					<dd class="text-ink-gray-9" data-fabric-bill-work-order>{{ bill.work_order || "—" }}<span v-if="bill.work_order_status" class="text-ink-gray-5"> · {{ bill.work_order_status }}</span></dd>
				</template>
			</dl>

			<section class="flex flex-col gap-2">
				<div class="flex items-center justify-between">
					<span class="text-[13px] font-medium text-ink-gray-5">Images</span>
					<span class="text-xs text-ink-gray-5">{{ (bill.images ?? []).length }}</span>
				</div>
				<div v-if="editable" class="flex flex-col gap-1" data-fabric-bill-add-images>
					<span class="text-xs text-ink-gray-6">Add images</span>
					<FabricBillImagePicker :loading="isAdding" @pick="addImages" />
				</div>
				<ul v-if="(bill.images ?? []).length" class="grid grid-cols-3 gap-2">
					<li v-for="url in bill.images" :key="url" class="aspect-square overflow-hidden rounded-lg bg-surface-gray-2">
						<a :href="url" target="_blank" rel="noopener"><img :src="url" alt="Bill image" class="size-full object-cover" /></a>
					</li>
				</ul>
				<p v-else class="text-sm text-ink-gray-5">No images.</p>
			</section>

			<section class="flex flex-col gap-2">
				<template v-if="editable">
					<Textarea v-model="comments" label="Comments" rows="3" />
					<Button v-if="commentsChanged" variant="solid" class="min-h-11" :loading="isSavingComments" data-fabric-bill-save-comments @click="saveComments">Save comments</Button>
				</template>
				<template v-else>
					<span class="text-[13px] font-medium text-ink-gray-5">Comments</span>
					<p class="text-sm whitespace-pre-line text-ink-gray-9" data-fabric-bill-comments-text>{{ bill.comments || "—" }}</p>
				</template>
			</section>

			<p v-if="error" role="alert" class="rounded-lg border border-outline-red-2 bg-surface-red-1 p-3 text-sm text-ink-red-4">{{ error }}</p>
		</div>
		<p v-else role="alert" class="m-4 text-sm text-ink-red-4">{{ error }}</p>
		<template #footer>
			<Button class="min-h-11 flex-1 sm:flex-none" @click="open = false">Close</Button>
			<Button v-if="editable" :as="RouterLink" :to="{ name: 'fabric-bill-edit', params: { name }, query: route.query }" variant="outline" class="min-h-11 flex-1 sm:flex-none" data-fabric-bill-edit>
				<Icon name="pencil" :size="16" />Edit
			</Button>
		</template>
	</Dialog>
</template>
