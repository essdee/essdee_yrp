<script setup>
import { computed, ref, watch } from "vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import FilterControl from "./FilterControl.vue"
import { isEmpty } from "./filters"

/** Legacy master filter bar: edits stay local until Apply; the X clears filters and search, then reloads. */
const props = defineProps({
	filters: { type: Array, required: true },
	values: { type: Object, required: true },
	search: { type: String, default: "" },
	loading: Boolean,
})

const emit = defineEmits(["replace", "clear"])
const draft = ref({ ...props.values })
const hasValues = computed(() => Object.values(draft.value).some((value) => !isEmpty(value)) || Boolean(props.search))

watch(
	() => props.values,
	(values) => (draft.value = { ...values }),
)
</script>

<template>
	<!-- Fusion master filter bar: the fields share one row with the search; Apply sits at the end. -->
	<form class="flex min-w-0 flex-col gap-2 sm:flex-[4] sm:flex-row sm:flex-wrap sm:items-center" data-filter-bar @submit.prevent="emit('replace', { ...draft })">
		<div v-for="filter in filters" :key="filter.fieldname" class="w-full sm:min-w-28 sm:flex-1">
			<FilterControl v-model="draft[filter.fieldname]" :filter="filter" :values="draft" />
		</div>
		<div class="flex items-center justify-end gap-2">
			<Button v-if="hasValues" variant="ghost" aria-label="Clear filters" title="Clear filters" @click="emit('clear')">
				<Icon name="close" :size="14" />
			</Button>
			<Button variant="solid" type="submit" :loading="loading">
				<Icon v-if="!loading" name="refresh" :size="14" />
				Apply
			</Button>
		</div>
	</form>
</template>
