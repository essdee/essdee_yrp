<script setup>
/** The stacked size labels of one slot column; a blank line keeps its height so lines align across columns. */
defineProps({ lines: { type: Array, required: true } })
</script>

<template>
	<span class="block" data-size-header>
		<span v-for="(label, index) in lines" :key="index" class="block whitespace-nowrap">{{ label || " " }}</span>
	</span>
</template>
