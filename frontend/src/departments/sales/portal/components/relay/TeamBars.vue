<script setup>
import { computed } from "vue"
import { getTeamBars } from "./dashboard"

/** Replies per member on the chosen day as horizontal bars, with open and closed tickets beside them. */
const props = defineProps({
	members: { type: Array, required: true },
	title: { type: String, required: true },
})
const rows = computed(() => getTeamBars(props.members))
</script>

<template>
	<section class="min-w-0 rounded-lg border border-outline-gray-1 bg-surface-cards p-4" data-team>
		<div class="mb-3 flex items-center justify-between gap-2">
			<h2 class="text-sm font-semibold text-ink-gray-9">{{ title }}</h2>
			<span class="text-xs text-ink-gray-5">Replies</span>
		</div>
		<p v-if="!rows.length" class="text-sm text-ink-gray-5">No open tickets, replies or closed tickets.</p>
		<ul v-else class="grid gap-2.5">
			<li v-for="row in rows" :key="row.user" class="grid grid-cols-[minmax(0,7rem)_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 sm:grid-cols-[minmax(0,10rem)_minmax(0,1fr)_auto]" :data-member="row.user">
				<span class="truncate text-sm font-medium text-ink-gray-9" :title="row.full_name">{{ row.full_name }}</span>
				<div class="flex min-w-0 items-center gap-2">
					<div class="h-2.5 min-w-0 flex-1 rounded-full bg-surface-gray-2">
						<div class="h-full rounded-full bg-accent" :style="{ width: `${row.width}%` }" />
					</div>
					<span class="w-8 shrink-0 text-right text-sm font-semibold tabular-nums text-ink-gray-9" data-replies>{{ row.replies }}</span>
				</div>
				<span class="col-start-2 text-[11px] text-ink-gray-5 tabular-nums sm:col-start-3 sm:w-36 sm:text-right" data-tickets>
					{{ row.open_tickets }} open · {{ row.tickets_closed }} closed tickets
				</span>
			</li>
		</ul>
	</section>
</template>
