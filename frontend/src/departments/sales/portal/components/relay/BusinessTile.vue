<script setup>
/** One business type: its chats now and the chosen day's messages in and replies. */
defineProps({
	label: { type: String, required: true },
	now: { type: Object, required: true },
	day: { type: Object, required: true },
	dayLabel: { type: String, required: true },
})
</script>

<template>
	<div class="min-w-0 rounded-lg border border-outline-gray-1 bg-surface-cards p-3" :data-business-tile="label">
		<div class="flex items-baseline justify-between gap-2">
			<h3 class="truncate text-sm font-semibold text-ink-gray-9">{{ label }}</h3>
			<span class="shrink-0 text-xs text-ink-gray-5 tabular-nums">{{ now.chats.toLocaleString() }} chats</span>
		</div>
		<dl class="mt-3 grid grid-cols-3 gap-2 text-center">
			<div>
				<dt class="text-[11px] text-ink-gray-5">Waiting</dt>
				<dd class="text-lg font-semibold tabular-nums text-ink-gray-9" data-figure="awaiting_reply">{{ now.awaiting_reply }}</dd>
			</div>
			<div>
				<dt class="text-[11px] text-ink-gray-5">Unread</dt>
				<dd class="text-lg font-semibold tabular-nums text-ink-gray-9" data-figure="unread">{{ now.unread }}</dd>
			</div>
			<div>
				<dt class="text-[11px] text-ink-gray-5">Open tickets</dt>
				<dd class="text-lg font-semibold tabular-nums text-ink-gray-9" data-figure="open_tickets">{{ now.open_tickets }}</dd>
			</div>
		</dl>
		<p v-if="now.awaiting_over_24h" class="mt-1 text-center text-[11px] font-medium text-ink-red-4">{{ now.awaiting_over_24h }} waiting over 24 h</p>
		<p class="mt-3 border-t border-outline-gray-1 pt-2 text-xs text-ink-gray-6 tabular-nums" data-day>
			{{ dayLabel }}: <span class="font-semibold text-ink-gray-9">{{ day.incoming }}</span> in ·
			<span class="font-semibold text-ink-gray-9">{{ day.replies }}</span> replies
		</p>
	</div>
</template>
