<script setup>
import { computed, ref } from "vue"
import { queueOutstandingSends } from "@/api/accounts"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import OutstandingTemplatePicker from "./OutstandingTemplatePicker.vue"
import { createRequestKey, SEND_STATUS } from "./outstanding-send"
import { useOutstandingSendJob } from "./useOutstandingSendJob"

/** Collection Follow-Up bulk send: the selection bar, a confirm with the template, then the background job's progress per
 * customer from realtime events, polled as a fallback, with Retry failed (a new key, failed customers only, the
 * job's template). */
const props = defineProps({ keys: { type: Array, required: true } })
const emit = defineEmits(["clear", "select-all"])

const MAX_CUSTOMERS = 200
const isConfirming = ref(false)
const isProgressOpen = ref(false)
const isQueueing = ref(false)
const action = ref("")
const { job, error, isDone, follow, poll } = useOutstandingSendJob(() => isProgressOpen.value)

const counts = computed(() => {
	const total = { sent: 0, skipped: 0, failed: 0 }
	for (const row of job.value?.results ?? []) total[row.status] += 1
	return total
})
const failed = computed(() => (job.value?.results ?? []).filter((row) => row.status === "failed").map((row) => row.customer))
const isTooMany = computed(() => props.keys.length > MAX_CUSTOMERS)

async function queue(customers, template) {
	isQueueing.value = true
	error.value = ""
	try {
		const next = await queueOutstandingSends(customers, template, createRequestKey())
		isConfirming.value = false
		isProgressOpen.value = true
		follow(next)
	} catch (failure) {
		error.value = failure.message
	} finally {
		isQueueing.value = false
	}
}

</script>

<template>
	<div
		class="sticky bottom-0 z-10 flex flex-wrap items-center gap-2 rounded-lg border border-outline-gray-2 bg-surface-cards px-3 py-2 shadow-[0_-3px_8px_rgba(0,0,0,0.06)]"
		data-send-bar
	>
		<span class="text-sm font-semibold text-ink-gray-9 tabular-nums">{{ keys.length }} selected</span>
		<button type="button" class="text-sm text-ink-gray-6 underline-offset-4 hover:underline" @click="emit('select-all')">Select all</button>
		<button type="button" class="text-sm text-ink-gray-6 underline-offset-4 hover:underline" @click="emit('clear')">Clear</button>
		<span v-if="isTooMany" class="text-xs text-ink-red-4">Select at most {{ MAX_CUSTOMERS }}</span>
		<button v-if="job && !isProgressOpen" type="button" class="text-sm font-medium text-accent underline-offset-4 hover:underline" data-send-view @click="isProgressOpen = true; poll()">
			{{ isDone ? "Last send" : "Sending…" }} {{ job.done }} / {{ job.total }}
		</button>
		<Button class="ml-auto" variant="solid" :disabled="isTooMany" data-send-bar-send @click="isConfirming = true">
			<Icon name="whatsapp" :size="14" />
			Send outstanding
		</Button>
	</div>

	<Dialog v-model:open="isConfirming" title="Send outstanding on WhatsApp" icon="whatsapp" size="sm">
		<div class="flex flex-col gap-3">
			<p class="text-ink-gray-8">Each selected customer gets their outstanding PDF on every contact WhatsApp number.</p>
			<OutstandingTemplatePicker v-model:action="action" :disabled="isQueueing" />
		</div>
		<p v-if="error" class="mt-3 flex items-start gap-2 rounded-md bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" role="alert" data-send-error>
			<Icon name="alert" :size="15" class="mt-px shrink-0" />
			{{ error }}
		</p>
		<template #actions>
			<Button variant="outline" @click="isConfirming = false">Cancel</Button>
			<Button variant="solid" :loading="isQueueing" :disabled="!action" data-send-confirm @click="queue(keys, action)">Send to {{ keys.length }} customers</Button>
		</template>
	</Dialog>

	<Dialog v-model:open="isProgressOpen" title="Sending outstanding" icon="whatsapp" size="md">
		<div v-if="job" class="flex flex-col gap-3">
			<div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm" data-send-progress>
				<span class="font-semibold text-ink-gray-9 tabular-nums">{{ job.done }} / {{ job.total }}</span>
				<span v-for="(status, key) in SEND_STATUS" :key="key" class="flex items-center gap-1 tabular-nums" :class="status.tone">
					<Icon :name="status.icon" :size="13" />
					{{ counts[key] }} {{ status.label.toLowerCase() }}
				</span>
				<span v-if="!isDone" class="text-xs text-ink-gray-5">Sending…</span>
			</div>
			<div class="h-1.5 overflow-hidden rounded-full bg-surface-gray-2">
				<div class="h-full bg-accent transition-[width]" :style="{ width: `${job.total ? (job.done * 100) / job.total : 0}%` }" />
			</div>
			<ul class="flex flex-col divide-y divide-outline-gray-1">
				<li v-for="row in job.results" :key="row.customer" class="flex flex-wrap items-center gap-x-2 gap-y-0.5 py-2" :data-send-row="row.customer">
					<Icon :name="SEND_STATUS[row.status].icon" :size="14" :class="SEND_STATUS[row.status].tone" />
					<span class="min-w-0 flex-1 truncate font-medium text-ink-gray-8">{{ row.customer_name }}</span>
					<span class="text-xs" :class="SEND_STATUS[row.status].tone">{{ SEND_STATUS[row.status].label }}</span>
					<span v-if="row.numbers.length" class="w-full pl-6 text-xs text-ink-gray-5 tabular-nums">{{ row.numbers.join(", ") }}</span>
					<span v-if="row.error" class="w-full pl-6 text-xs text-ink-gray-5">{{ row.error }}</span>
				</li>
			</ul>
			<p v-if="error" class="flex items-start gap-2 rounded-md bg-surface-red-1 px-3 py-2 text-sm text-ink-red-4" role="alert">
				<Icon name="alert" :size="15" class="mt-px shrink-0" />
				{{ error }}
			</p>
		</div>
		<template #actions>
			<Button v-if="isDone && failed.length" variant="outline" :loading="isQueueing" data-send-retry @click="queue(failed, job.action)">
				<Icon name="refresh" :size="14" />
				Retry failed ({{ failed.length }})
			</Button>
			<Button variant="solid" @click="isProgressOpen = false">{{ isDone ? "Done" : "Hide" }}</Button>
		</template>
	</Dialog>
</template>
