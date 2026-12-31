<script setup>
import { watch } from "vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import { useToastStore } from "@/stores/toast"
import { loadApplicable } from "./applicable"

/** The Scheme filter: picking one loads its applicable Sales Partners (Fusion "Scheme filter failed"). */
const props = defineProps({
	filter: { type: Object, required: true },
	showLabel: Boolean,
})
const model = defineModel({ type: [String, Array, Object], default: "" })
const toast = useToastStore()

watch(
	model,
	(scheme) =>
		loadApplicable(scheme).catch((error) => toast.error("Scheme filter failed", error?.message || "Unable to load applicable sales partners.")),
	{ immediate: true },
)
</script>

<template>
	<LinkInput v-model="model" doctype="EYP Scheme" :label="showLabel ? props.filter.label : ''" :placeholder="props.filter.placeholder" :aria-label="props.filter.label" />
</template>
