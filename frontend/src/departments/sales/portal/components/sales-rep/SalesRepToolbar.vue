<script setup>
import ReportGeneratedAt from "@/components/report/ReportGeneratedAt.vue"
import ListFilters from "@/components/list/ListFilters.vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"

/** Fusion's Sales Representative header actions: the shared filters drawer and Refresh. */
defineProps({
	config: { type: Object, required: true },
	values: { type: Object, required: true },
	isLoading: Boolean,
	invalid: { type: String, default: "" },
	/** Shown in the workspace header, as on Fusion's Summary tab. */
	inHeader: Boolean,
	/** The shown result's generation time. */
	generatedAt: { type: String, default: "" },
})
const emit = defineEmits(["replace", "refresh"])
</script>

<template>
	<Teleport defer to="[data-workspace-header-slot]" :disabled="!inHeader">
		<div class="flex items-center justify-end gap-2">
			<ReportGeneratedAt v-if="generatedAt" :at="generatedAt" />
			<ListFilters :filters="config.filters" :values="values" drawer :title="config.filterTitle" @replace="emit('replace', $event)" />
			<Button variant="outline" :loading="isLoading" title="Refresh" aria-label="Refresh" :disabled="Boolean(invalid)" @click="emit('refresh')">
				<Icon v-if="!isLoading" name="refresh" :size="15" />
			</Button>
		</div>
	</Teleport>
</template>
