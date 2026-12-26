<script setup>
import { computed, ref, watch } from "vue"
import { getOutstandingSendPreview, queueOutstandingSends } from "@/api/accounts"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { useToastStore } from "@/stores/toast"
import OutstandingTemplatePicker from "./OutstandingTemplatePicker.vue"
import { createRequestKey, SEND_STATUS } from "./outstanding-send"
import { useOutstandingSendJob } from "./useOutstandingSendJob"

/** Collection Follow-Up > Send on WhatsApp: the template, the customer's numbers (all ticked), the filled message
 * and the Ledger PDF name. Send queues a background job, so the sheet can close at once; while open it shows one
 * result per number. A bottom sheet on phones. One request key per open sheet. */
const props = defineProps({ row: { type: Object, required: true } })
const open = defineModel("open", { type: Boolean, default: false })

const toast = useToastStore()
const requestKey = createRequestKey()
const action = ref("")
const preview = ref(null)
const ticked = ref([])
const isLoading = ref(false)
const isSending = ref(false)
const { job, error, isDone, follow, stop } = useOutstandingSendJob(() => open.value)
const customerResult = computed(() => job.value?.results[0])
const results = computed(() => customerResult.value?.sends ?? null)
const sendError = computed(() => (customerResult.value?.sends.length ? "" : (customerResult.value?.error ?? "")))
const statusOf = (number) => SEND_STATUS[results.value?.find((result) => result.number === number)?.status]
const canSend = computed(
	() => preview.value?.action === action.value && ticked.value.length > 0 && !isLoading.value && !isSending.value && !job.value,
)

/** The numbers stay as ticked when the user picks another template. */
async function load() {
	isLoading.value = true
	error.value = ""
	try {
		const next = await getOutstandingSendPreview(props.row.customer, action.value)
		if (!preview.value) ticked.value = next.numbers.map((row) => row.number)
		preview.value = next
	} catch (failure) {
		error.value = failure.message
	} finally {
		isLoading.value = false
	}
}

async function send() {
	isSending.value = true
	error.value = ""
	try {
		const next = await queueOutstandingSends([props.row.customer], action.value, requestKey, ticked.value)
		toast.show({ title: "Sending on WhatsApp in the background", message: preview.value.customer_name })
		follow(next)
	} catch (failure) {
		error.value = failure.message
	} finally {
		isSending.value = false
	}
}

watch(action, (value) => value && load())
watch(open, (value) => value || stop())
</script>

<template>
	<Dialog v-model:open="open" title="Send outstanding on WhatsApp" icon="whatsapp" size="sm">
		<div class="flex flex-col gap-3" data-send-sheet>
			<OutstandingTemplatePicker v-model:action="action" :disabled="Boolean(job) || isSending" />
			<div v-if="isLoading && !preview" class="flex justify-center py-6"><Spinner /></div>
			<template v-if="preview">
				<p class="font-semibold text-ink-gray-9" data-send-customer>
					{{ preview.customer_name }}
					<span class="font-normal text-ink-gray-5">· {{ preview.customer }}</span>
				</p>
				<fieldset class="flex flex-col gap-1">
					<legend class="mb-1 text-xs font-semibold text-ink-gray-6">WhatsApp numbers</legend>
					<p v-if="!preview.numbers.length" class="text-sm text-ink-gray-5">No contact with a WhatsApp number.</p>
					<label
						v-for="number in preview.numbers"
						:key="number.number"
						class="flex min-h-10 items-center gap-2.5 rounded-md border border-outline-gray-1 px-2.5 py-1.5"
						:data-send-number="number.number"
					>
						<input v-model="ticked" type="checkbox" class="size-4 accent-(--surface-gray-7)" :value="number.number" :disabled="Boolean(job)" />
						<span class="min-w-0 flex-1 truncate">{{ number.contact_name }}</span>
						<span class="text-ink-gray-6 tabular-nums">{{ number.number }}</span>
						<Icon v-if="statusOf(number.number)" :name="statusOf(number.number).icon" :size="14" :class="statusOf(number.number).tone" />
					</label>
				</fieldset>
				<div class="flex flex-col gap-1">
					<p class="text-xs font-semibold text-ink-gray-6">Message</p>
					<p class="rounded-md bg-surface-gray-1 px-3 py-2 whitespace-pre-line text-ink-gray-8" data-send-message>{{ preview.text }}</p>
					<p class="flex items-center gap-1.5 text-xs text-ink-gray-6" data-send-file>
						<Icon name="paperclip" :size="12" />
						{{ preview.file_name }}
					</p>
				</div>
			</template>
			<p v-if="job && !isDone" class="flex items-center gap-2 text-sm text-ink-gray-6" data-send-pending>
				<Spinner :size="14" />
				Sending in the background… you can close this.
			</p>
			<ul v-if="results?.length" class="flex flex-col gap-1" data-send-results>
				<li v-for="result in results" :key="`${result.contact}:${result.number}`" class="flex flex-wrap items-center gap-1.5 text-sm" :data-send-result="result.number ?? result.contact">
					<Icon :name="SEND_STATUS[result.status].icon" :size="14" :class="SEND_STATUS[result.status].tone" />
					<span class="font-medium">{{ SEND_STATUS[result.status].label }}</span>
					<span class="text-ink-gray-6 tabular-nums">{{ result.number ?? result.contact }}</span>
					<span v-if="result.error" class="w-full pl-5 text-xs text-ink-gray-5">{{ result.error }}</span>
				</li>
			</ul>
			<p v-if="error || sendError" class="flex items-start gap-2 rounded-md bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" role="alert" data-send-error>
				<Icon name="alert" :size="15" class="mt-px shrink-0" />
				{{ error || sendError }}
			</p>
		</div>
		<template #actions>
			<Button variant="outline" data-send-close @click="open = false">{{ isDone ? "Done" : job ? "Close" : "Cancel" }}</Button>
			<Button v-if="!job" variant="solid" :loading="isSending" :disabled="!canSend" data-send-submit @click="send">
				<Icon v-if="!isSending" name="send" :size="14" />
				Send
			</Button>
		</template>
	</Dialog>
</template>
