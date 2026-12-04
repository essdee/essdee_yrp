<template>
	<p v-if="!images.length" class="fabric-bill-images__empty">No images.</p>
	<ul v-else class="fabric-bill-images__grid">
		<li v-for="(url, index) in images" :key="url">
			<a :href="url" target="_blank" rel="noopener" :aria-label="`Open image ${index + 1}`"><img :src="url" :alt="`Fabric Bill image ${index + 1}`" loading="lazy" /></a>
		</li>
	</ul>
</template>

<script setup>
/** Read-only gallery of a Fabric Bill's images; each opens full size in a new tab. */
defineProps({ images: { type: Array, default: () => [] } })
</script>

<style scoped>
.fabric-bill-images__empty { margin: 0; color: var(--erp-text-muted); }
.fabric-bill-images__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(120px, 1fr)); gap: 10px; margin: 0; padding: 0; list-style: none; }
.fabric-bill-images__grid img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover; border: 1px solid var(--erp-border); border-radius: var(--erp-control-radius); }
</style>
