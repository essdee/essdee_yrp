<script setup>
import { computed, ref, watch } from "vue"
import { storeToRefs } from "pinia"
import { useBootStore } from "@/stores/boot"

/** The configured logo (the square mark uses the splash image); the default slot renders instead when there is none or it fails to load. */
const props = defineProps({ variant: { type: String, default: "app" } })
const { branding } = storeToRefs(useBootStore())
const variantImages = { banner: "bannerImage", mark: "splashImage" }
const logo = computed(() => branding.value[variantImages[props.variant]] || branding.value.appLogo)
const failed = ref(false)
watch(logo, () => (failed.value = false))
</script>

<template>
	<img
		v-if="logo && !failed"
		:src="logo"
		:alt="branding.appName"
		class="object-contain"
		@error="failed = true"
	/>
	<slot v-else />
</template>
