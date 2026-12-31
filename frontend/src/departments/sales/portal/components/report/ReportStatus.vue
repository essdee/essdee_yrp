<script setup>
import { computed } from "vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import Spinner from "@/components/ui/Spinner.vue"

/** Fusion loading overlay; failed or expired requests can be run again. */
const props = defineProps({
	status: { type: String, required: true },
	error: { type: Object, default: null },
	isLive: Boolean,
	isWorking: Boolean,
})
const emit = defineEmits(["rerun"])

const TEXT = {
	submitting: "Loading…",
	queued: "Loading…",
	running: "Loading…",
	cancelled: "Report cancelled.",
	expired: "This result has expired.",
}
const isWaiting = computed(() => ["submitting", "queued", "running"].includes(props.status))
const text = computed(() => {
	if (props.status === "loading") return "Loading…"
	if (props.status === "failed") return props.error?.message || "The report could not be generated."
	if (props.status === "ready" && props.isWorking) return "Working…"
	return TEXT[props.status] ?? ""
})
const tone = computed(() => (props.status === "failed" ? "text-ink-red-4" : "text-ink-gray-6"))
</script>

<template>
	<div v-if="text || (!isLive && isWaiting)" class="flex min-h-8 flex-wrap items-center gap-x-3 gap-y-1 text-sm" :class="(isWaiting || status === 'loading') && 'absolute inset-0 z-30 flex-col justify-center bg-surface-cards/80'" role="status" aria-live="polite" data-report-status :data-status="status">
		<span class="inline-flex min-w-0 items-center gap-2" :class="tone">
			<Spinner v-if="isWaiting || status === 'loading' || isWorking" :size="14" />
			<Icon v-else-if="status === 'failed'" name="alert" :size="14" />
			<span>{{ text }}</span>
			<span v-if="status === 'failed' && error?.reference" class="text-ink-gray-5">Reference: {{ error.reference }}</span>
		</span>
		<span v-if="!isLive && isWaiting" class="text-ink-gray-5" data-report-offline>Connection lost. Reconnecting…</span>
		<Button v-if="['failed', 'cancelled', 'expired'].includes(status)" variant="subtle" @click="emit('rerun')">
			<Icon name="refresh" :size="14" />
			Run again
		</Button>
	</div>
</template>
