<script setup>
import Icon from "@/components/ui/Icon.vue"

defineProps({
	title: { type: String, required: true },
	backLabel: { type: String, default: "" },
	/** Fusion's packing slip editor uses an outlined back button; the order editor a plain arrow. */
	backOutlined: Boolean,
	/** Fusion editors show the page's icon in a tile beside the title. */
	icon: { type: String, default: "" },
})
defineEmits(["back"])
</script>

<template>
	<header
		class="sticky top-0 z-20 flex flex-wrap items-center gap-2 border-b border-outline-gray-1 bg-surface-cards px-4 py-3 max-md:px-2 max-md:py-1.5"
	>
		<div class="flex min-w-0 flex-[1_1_8rem] items-center gap-2 max-md:gap-1">
			<button
				v-if="backLabel"
				type="button"
				class="grid size-8 shrink-0 place-items-center rounded-md hover:bg-surface-gray-2 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none max-md:size-11"
				:class="backOutlined ? 'border border-outline-gray-3 bg-surface-cards text-ink-gray-8' : 'text-ink-gray-5'"
				:aria-label="backLabel"
				:title="backLabel"
				@click="$emit('back')"
			>
				<Icon name="arrowLeft" :size="17" />
			</button>
			<span v-if="icon" class="grid size-8 shrink-0 place-items-center rounded-lg bg-accent/8 text-accent" aria-hidden="true">
				<Icon :name="icon" :size="16" />
			</span>
			<div class="min-w-0 flex-1">
				<div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
					<h1 class="truncate text-base font-semibold text-ink-gray-9">{{ title }}</h1>
					<slot name="indicators" />
				</div>
				<slot name="subtitle" />
			</div>
		</div>
		<div v-if="$slots.actions" class="ml-auto flex max-w-full shrink-0 flex-wrap items-center justify-end gap-2 max-md:[&_button]:min-h-11">
			<slot name="actions" />
		</div>
	</header>
</template>
