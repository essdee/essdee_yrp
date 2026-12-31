<script setup>
defineProps({
	label: { type: String, required: true },
	color: { type: String, default: "gray" },
})

const tones = {
	gray: "bg-surface-gray-1 text-ink-gray-8",
	blue: "bg-surface-blue-1 text-ink-blue-3",
	orange: "bg-surface-orange-1 text-ink-orange-3",
	yellow: "bg-surface-yellow-1 text-ink-yellow-3",
	green: "bg-surface-green-1 text-ink-green-3",
	red: "bg-surface-red-1 text-ink-red-4",
}
</script>

<template>
	<span
		class="inline-flex max-w-full items-center rounded-xs px-2 py-0.5 text-xs font-medium whitespace-nowrap"
		:class="tones[color] ?? tones.gray"
		:data-indicator="color"
	>
		<span class="truncate">{{ label }}</span>
	</span>
</template>
