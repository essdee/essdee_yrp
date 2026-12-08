<template>
	<section class="supplier-bill erp-card" aria-labelledby="supplier-bill-title" :aria-busy="uploading || busy">
		<h2 id="supplier-bill-title" class="supplier-bill__title">Supplier Bill</h2>
		<div class="supplier-bill__body">
			<a v-if="modelValue" :href="modelValue" target="_blank" rel="noopener" class="supplier-bill__file">
				<i class="pi pi-file-pdf" aria-hidden="true" /><span>{{ fileLabel }}</span>
			</a>
			<span v-else class="supplier-bill__empty">No supplier bill uploaded.</span>
			<template v-if="canUpload">
				<Button
					:label="modelValue ? 'Replace Bill' : 'Upload Bill'"
					icon="pi pi-upload"
					severity="secondary"
					:loading="uploading || busy"
					:disabled="uploading || busy"
					@click="picker?.click()"
				/>
				<input ref="picker" type="file" accept="application/pdf,image/*" aria-label="Choose supplier bill" hidden @change="upload" />
			</template>
		</div>
		<span v-if="uploading" role="status" aria-live="polite" class="supplier-bill__progress">Uploading {{ progress }}%</span>
		<DocumentErrorDialog :message="error" title="Supplier bill could not be uploaded" @dismiss="error = ''" />
	</section>
</template>

<script setup>
import Button from "primevue/button"
import { computed, onBeforeUnmount, ref } from "vue"

import { uploadFile } from "../../../api/frappe.js"
import DocumentErrorDialog from "../../../components/documents/DocumentErrorDialog.vue"

const props = defineProps({
	modelValue: { type: String, default: "" },
	docname: { type: String, default: "" },
	canUpload: { type: Boolean, default: false },
	busy: { type: Boolean, default: false },
})
const emit = defineEmits(["uploaded"])
const picker = ref(null)
const uploading = ref(false)
const progress = ref(0)
const error = ref("")
const fileLabel = computed(() => decodeURIComponent(props.modelValue.split("?")[0].split("/").pop()))
let controller = null

async function upload(event) {
	const file = event.target.files?.[0]
	event.target.value = ""
	if (!file || uploading.value) return
	uploading.value = true
	progress.value = 0
	error.value = ""
	controller = new AbortController()
	try {
		const result = await uploadFile(file, {
			doctype: "YRP Bill Tracking",
			docname: props.docname,
			fieldname: "sd_yrp_supplier_bill",
			signal: controller.signal,
			onProgress: (value) => { progress.value = value },
		})
		if (!result.file_url) throw new Error("The upload did not return a file URL.")
		emit("uploaded", result.file_url)
	} catch (reason) {
		if (reason.name !== "AbortError") error.value = reason?.message || "Unable to upload the supplier bill."
	} finally {
		uploading.value = false
	}
}

onBeforeUnmount(() => controller?.abort())
</script>

<style scoped>
.supplier-bill { min-width: 0; overflow: hidden; border-color: var(--erp-border); box-shadow: var(--erp-shadow-xs); }
.supplier-bill__title { margin: 0; padding: 12px 14px; border-bottom: 1px solid var(--erp-border); color: var(--erp-text); font-size: var(--erp-font-size-body, 14px); font-weight: 700; }
.supplier-bill__body { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--erp-space-2); padding: 12px 14px; }
.supplier-bill__file { display: inline-flex; min-width: 0; align-items: center; gap: 6px; color: var(--erp-accent-ink); overflow-wrap: anywhere; }
.supplier-bill__empty, .supplier-bill__progress { color: var(--erp-text-muted); font-size: var(--erp-font-size-caption); }
.supplier-bill__progress { display: block; padding: 0 14px 12px; }
@media (max-width: 640px) { .supplier-bill__body :deep(.p-button) { width: 100%; } }
</style>
