<script setup>
import { computed, defineAsyncComponent, useId } from "vue"
import Input from "@/components/ui/Input.vue"
import Select from "@/components/ui/Select.vue"

const LinkInput = defineAsyncComponent(() => import("@/components/ui/LinkInput.vue").then((m) => m.default))
const MultiLinkInput = defineAsyncComponent(() => import("@/components/ui/MultiLinkInput.vue").then((m) => m.default))

const props = defineProps({
	filter: { type: Object, required: true },
	values: { type: Object, default: () => ({}) },
	showLabel: Boolean,
})

const model = defineModel({ type: [String, Array, Object], default: "" })
const id = useId()
const label = computed(() => (props.showLabel ? props.filter.label : ""))
const placeholder = computed(() => props.filter.placeholder ?? props.filter.label)
const range = computed(() => (Array.isArray(model.value) ? model.value : ["", ""]))
const rangeLabels = computed(() => (props.showLabel && props.filter.rangeLabels) || null)
/** Desk link query for a filter: `getQuery` (or legacy `linkFilters`) reads the other filter values, `queryKey` names the server's fixed filters. */
const getQuery = computed(() => props.filter.getQuery ?? props.filter.linkFilters ?? null)

function setRange(index, value) {
	const next = [...range.value]
	next[index] = value
	model.value = next
}
</script>

<template>
	<component :is="filter.component" v-if="filter.component" v-model="model" :filter="filter" :values="values" :show-label="showLabel" />
	<LinkInput
		v-else-if="filter.type === 'link'"
		v-model="model"
		:doctype="filter.doctype"
		:search="filter.search"
		:select-on-tab="filter.selectOnTab"
		:query-key="filter.queryKey"
		:get-query="getQuery"
		:values="values"
		:label="label"
		:placeholder="placeholder"
		:aria-label="filter.label"
	/>
	<MultiLinkInput
		v-else-if="filter.type === 'multi-link'"
		:model-value="model"
		:doctype="filter.doctype"
		:search="filter.search"
		:max-pills="filter.maxPills"
		:query-key="filter.queryKey"
		:get-query="getQuery"
		:values="values"
		:label="label"
		:placeholder="placeholder"
		@update:model-value="model = $event"
	/>
	<Select
		v-else-if="filter.type === 'select'"
		v-model="model"
		:label="label"
		:options="filter.options"
		:placeholder="placeholder"
		:aria-label="filter.label"
	/>
	<div v-else-if="filter.type === 'check'" class="flex flex-col gap-1">
		<label :for="id" class="flex h-control cursor-pointer items-center gap-2 text-base text-ink-gray-8">
			<input
				:id="id"
				type="checkbox"
				class="size-4 rounded-xs accent-(--surface-gray-7)"
				:checked="model === '1'"
				@change="model = $event.target.checked ? '1' : ''"
			/>
			{{ filter.label }}
		</label>
		<p v-if="showLabel && filter.description" class="text-xs text-ink-gray-5">{{ filter.description }}</p>
	</div>
	<div v-else-if="filter.type === 'date-range'" class="flex flex-col gap-1.5">
		<span v-if="label && !rangeLabels" class="text-xs text-ink-gray-5">{{ label }}</span>
		<!-- Fusion's drawer stacks labelled From and To dates at full width. -->
		<div class="flex gap-1" :class="rangeLabels ? 'flex-col gap-3' : 'items-end'">
			<div v-for="index in [0, 1]" :key="index" class="min-w-0 flex-1">
				<Input
					:type="filter.inputType ?? 'date'"
					:label="rangeLabels?.[index] ?? ''"
					:required="Boolean(rangeLabels && filter.required)"
					:model-value="range[index]"
					:aria-label="`${filter.label} ${index ? 'to' : 'from'}`"
					:min="index ? range[0] || undefined : undefined"
					:max="index ? undefined : range[1] || undefined"
					@update:model-value="setRange(index, $event)"
				/>
			</div>
		</div>
	</div>
	<Input v-else v-model="model" :label="label" :placeholder="placeholder" :aria-label="filter.label" />
</template>
