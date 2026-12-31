<script setup>
import { computed, defineAsyncComponent } from "vue"
import RunReportView from "./RunReportView.vue"

/** Reports run on the server; one with its own `view` (the Orders Dashboard cards) renders that instead of the table. */
const props = defineProps({ config: { type: Object, required: true } })
const view = computed(() => props.config.view && defineAsyncComponent(props.config.view))
</script>

<template>
	<component :is="view" v-if="view" :config="config" />
	<RunReportView v-else :config="config" />
</template>
