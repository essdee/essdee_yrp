<script setup>
import { ref } from "vue"
import { getOutstandingSendTemplates } from "@/api/accounts"
import Spinner from "@/components/ui/Spinner.vue"
import { PDF_NOTE } from "./outstanding-send"

/** The outstanding send's WhatsApp template: one radio per Relay action, the first sendable one chosen. A template
 * Relay cannot fill stays listed, disabled, with the server's reason. */
defineProps({ disabled: Boolean })
const action = defineModel("action", { type: String, default: "" })

const templates = ref([])
const error = ref("")
const isLoading = ref(true)

async function load() {
	try {
		templates.value = await getOutstandingSendTemplates()
		action.value ||= templates.value.find((row) => !row.error)?.action ?? ""
	} catch (failure) {
		error.value = failure.message
	} finally {
		isLoading.value = false
	}
}

load()
</script>

<template>
	<fieldset class="flex flex-col gap-1" data-send-templates>
		<legend class="mb-1 text-xs font-semibold text-ink-gray-6">Template</legend>
		<Spinner v-if="isLoading" />
		<p v-else-if="error" class="text-sm text-ink-red-4" role="alert">{{ error }}</p>
		<p v-else-if="!templates.length" class="text-sm text-ink-gray-5">
			No WhatsApp template is set up. Ask a System Manager to set up the outstanding templates in Relay.
		</p>
		<label
			v-for="row in templates"
			:key="row.action"
			class="flex min-h-10 items-start gap-2.5 rounded-md border border-outline-gray-1 px-2.5 py-1.5"
			:class="row.error ? 'opacity-70' : 'cursor-pointer'"
			:data-send-template="row.action"
		>
			<input
				v-model="action"
				type="radio"
				name="outstanding-template"
				class="mt-0.5 size-4 shrink-0 accent-(--surface-gray-7)"
				:value="row.action"
				:disabled="disabled || Boolean(row.error)"
			/>
			<span class="flex min-w-0 flex-1 flex-col">
				<span class="font-medium text-ink-gray-8">{{ row.title }}</span>
				<span v-if="row.error" class="text-xs text-ink-red-4">{{ row.error }}</span>
				<span v-else class="text-xs text-ink-gray-5">{{ PDF_NOTE[row.pdf] }}</span>
			</span>
		</label>
	</fieldset>
</template>
