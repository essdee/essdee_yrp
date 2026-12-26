<script setup>
import Icon from "@/components/ui/Icon.vue"

/** Legacy FNavigationTile: icon, title, one-line description and an arrow. */
defineProps({
	to: { type: Object, required: true },
	title: { type: String, required: true },
	description: { type: String, default: "" },
	icon: { type: String, default: "" },
})
</script>

<template>
	<RouterLink
		:to="to"
		class="group grid min-h-17 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-outline-gray-1 bg-surface-cards p-3 text-left shadow-md transition hover:-translate-y-px hover:border-[color-mix(in_srgb,var(--accent)_28%,var(--outline-gray-1))] hover:shadow-[0_14px_28px_-22px_color-mix(in_srgb,var(--accent)_65%,transparent)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ring in-data-[density=compact]:min-h-14 in-data-[density=compact]:gap-2 in-data-[density=compact]:p-2"
		data-home-tile
	>
		<span class="grid size-9 place-items-center rounded-[0.625rem] bg-accent-soft text-accent" aria-hidden="true">
			<Icon v-if="icon" :name="icon" :size="19" />
		</span>
		<span class="flex min-w-0 flex-col">
			<span class="truncate text-[15px] font-semibold text-ink-gray-9">{{ title }}</span>
			<span v-if="description" class="truncate text-xs text-ink-gray-5">{{ description }}</span>
		</span>
		<Icon name="arrowUpRight" :size="16" class="text-ink-gray-5 transition group-hover:translate-x-px group-hover:-translate-y-px group-hover:text-accent" />
	</RouterLink>
</template>
