<script setup>
import { computed, ref } from "vue"
import { useRouter } from "vue-router"
import { importFixedAssets } from "@/api/audit"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"

/** Audit > Fixed Assets > Upload assets: the fixed asset register (.xlsx); then what was created, updated and
 * skipped (with the reason of each skipped row). */
const router = useRouter()
const file = ref(null)
const isSaving = ref(false)
const error = ref("")
const result = ref(null)
const open = computed({ get: () => true, set: (value) => !value && close() })

function close() {
	router.replace({ name: "audit", query: { tab: "asset-register" } })
}

function pick(event) {
	file.value = event.target.files?.[0] ?? null
	result.value = null
	error.value = ""
}

async function submit() {
	if (!file.value) return
	isSaving.value = true
	error.value = ""
	try {
		result.value = await importFixedAssets(file.value)
	} catch (uploadError) {
		error.value = uploadError?.message || "Failed to upload the assets"
	} finally {
		isSaving.value = false
	}
}
</script>

<template>
	<Dialog v-model:open="open" title="Upload Assets" icon="upload" size="form">
		<div class="flex flex-col gap-4" data-fixed-asset-upload>
			<label class="flex flex-col gap-1.5">
				<span class="text-[13px] font-medium text-ink-gray-5">Fixed asset register (.xlsx)<span class="ml-0.5 text-ink-red-4" aria-hidden="true">*</span></span>
				<input
					type="file"
					accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
					class="text-sm text-ink-gray-8 file:mr-3 file:rounded-sm file:border file:border-outline-gray-2 file:bg-surface-cards file:px-3 file:py-1.5 file:text-sm"
					data-fixed-asset-file
					@change="pick"
				/>
			</label>
			<p class="text-sm text-ink-gray-6">Every sheet with an Asset Code and a Current Location column is read; assets are added or updated by asset code.</p>
			<p v-if="error" role="alert" class="rounded-md border border-outline-red-2 bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" data-fixed-asset-upload-error>{{ error }}</p>
			<section v-if="result" class="flex flex-col gap-2" data-fixed-asset-upload-result>
				<div class="grid grid-cols-3 gap-2">
					<div v-for="[key, label, value] in [['created', 'Created', result.created], ['updated', 'Updated', result.updated], ['skipped', 'Skipped', result.skipped.length]]" :key="key" class="rounded-lg border border-outline-gray-2 bg-surface-cards p-2.5" :data-fixed-asset-upload-count="key">
						<p class="text-[11px] font-medium text-ink-gray-5 uppercase">{{ label }}</p>
						<p class="text-lg font-semibold text-ink-gray-9 tabular-nums">{{ value }}</p>
					</div>
				</div>
				<ul v-if="result.skipped.length" class="flex max-h-64 flex-col divide-y divide-outline-gray-1 overflow-y-auto rounded-md border border-outline-gray-2">
					<li v-for="row in result.skipped" :key="`${row.sheet}-${row.row}`" class="flex items-start gap-2 px-3 py-2 text-sm" data-fixed-asset-skipped>
						<Icon name="warning" :size="14" class="mt-0.5 shrink-0 text-ink-orange-3" />
						<span class="min-w-0 flex-1">
							<span class="font-medium text-ink-gray-9">{{ row.asset_code || "No code" }}</span>
							<span class="text-ink-gray-6"> · {{ row.sheet }} row {{ row.row }} · {{ row.reason }}</span>
						</span>
					</li>
				</ul>
			</section>
		</div>
		<template #actions>
			<Button variant="outline" :disabled="isSaving" @click="close">{{ result ? "Done" : "Cancel" }}</Button>
			<Button variant="solid" :disabled="!file" :loading="isSaving" data-fixed-asset-upload-submit @click="submit"><Icon name="upload" :size="14" />Upload</Button>
		</template>
	</Dialog>
</template>
