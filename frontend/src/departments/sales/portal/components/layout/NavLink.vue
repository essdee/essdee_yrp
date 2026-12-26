<script setup>
import { computed } from "vue"
import { RouterLink } from "vue-router"
import Icon from "@/components/ui/Icon.vue"

/** A rail item: a route (`to`), or an `href` outside the portal that opens in a new tab. */
const props = defineProps({
	item: { type: Object, required: true },
	expanded: Boolean,
})
const link = computed(() => (props.item.href ? { href: props.item.href, target: "_blank", rel: "noopener" } : { to: props.item.to }))
</script>

<template>
	<component
		:is="item.href ? 'a' : RouterLink"
		v-bind="link"
		:title="expanded ? undefined : item.label"
		class="group pointer-events-auto my-0.5 flex min-h-10 items-center gap-[0.65rem] rounded-md px-[0.65rem] py-[0.4rem] text-ink-gray-5 transition-colors duration-150 hover:bg-surface-gray-2 hover:text-ink-gray-9 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none [&.router-link-active]:bg-accent-soft [&.router-link-active]:text-accent"
		:class="expanded ? 'w-full' : 'w-12'"
	>
		<span class="grid size-7 shrink-0 place-items-center rounded-[0.45rem] group-[.router-link-active]:bg-surface-cards group-[.router-link-active]:shadow-[0_1px_4px_rgba(23,23,23,0.08)]">
			<Icon :name="item.icon" :size="18" />
		</span>
		<span class="truncate text-xs font-medium whitespace-nowrap sidebar-label" :class="expanded ? 'opacity-100' : '-translate-x-[5px] opacity-0'">
			{{ item.label }}
		</span>
	</component>
</template>
