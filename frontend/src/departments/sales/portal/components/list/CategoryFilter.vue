<script setup>
import { computed, onMounted, ref } from "vue"
import { getItemCategories } from "@/api/items"
import LinkInput from "@/components/ui/LinkInput.vue"
import Input from "@/components/ui/Input.vue"
import Select from "@/components/ui/Select.vue"
import MultiLinkInput from "@/components/ui/MultiLinkInput.vue"
import { toCategoryValues } from "./category-filter"
import { matchesFuzzy } from "./fuzzy"

/** One filter per Category of the YRP Item Category tree, its values from the same API (no per-filter search). */
const props = defineProps({ filter: { type: Object, required: true }, showLabel: Boolean })

const model = defineModel({ type: [Object, String], default: "" })
const categories = ref([])
const isLoading = ref(true)
const value = computed(() => (model.value && typeof model.value === "object" ? model.value : {}))
const controls = { multiselect: MultiLinkInput, link: LinkInput, select: Select, data: Input }

onMounted(async () => {
	try {
		categories.value = (await getItemCategories()).map((category) => {
			const control = props.filter.multiple && category.type === "link" ? { ...category, type: "multiselect" } : category
			return { ...control, props: getControlProps(control) }
		})
	} catch {
		categories.value = [] // the request has shown its toast
	} finally {
		isLoading.value = false
	}
})

/** The category's values as a Select's options, or a fixed choice list for the Link and MultiSelect pickers. */
function getControlProps({ type, values }) {
	if (type === "select") return { options: values }
	if (type === "data") return {}
	const search = async (text) =>
		values
			.filter((option) => matchesFuzzy([option.label, option.value], text))
			.map((option) => ({ value: option.value, description: option.label === option.value ? "" : option.label }))
	return { search, doctype: "YRP Item Category" }
}

function set(category, values) {
	const next = toCategoryValues({ ...value.value, [category]: values ?? [] })
	model.value = Object.keys(next).length ? next : ""
}
</script>

<template>
	<div class="flex flex-col gap-3" data-category-filter>
		<p v-if="isLoading" class="text-sm text-ink-gray-5">Loading filters...</p>
		<p v-else-if="!categories.length" class="text-sm text-ink-gray-5">No filters configured</p>
		<component
			v-for="category in categories"
			:is="controls[category.type] ?? MultiLinkInput"
			:key="category.name"
			v-bind="category.props"
			:label="category.label"
			:placeholder="`Any ${category.label.toLowerCase()}`"
			:model-value="category.type === 'multiselect' ? (value[category.name] ?? []) : (value[category.name]?.[0] ?? '')"
			@update:model-value="set(category.name, $event)"
		/>
	</div>
</template>
