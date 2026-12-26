<script setup>
import { useId } from "vue"

defineOptions({ inheritAttrs: false })

defineProps({
	label: { type: String, default: "" },
	rows: { type: [String, Number], default: 3 },
	required: Boolean,
})

const model = defineModel({ type: String, default: "" })
const id = useId()
</script>

<template>
	<div class="flex flex-col gap-1.5">
		<label v-if="label" :for="id" class="text-[13px] font-medium text-ink-gray-5">
			{{ label }}<span v-if="required" class="ml-0.5 text-ink-red-4" aria-hidden="true">*</span>
		</label>
		<textarea
			:id="id"
			v-model="model"
			:rows="rows"
			v-bind="$attrs"
			class="w-full rounded-sm border border-outline-gray-2 bg-surface-cards px-2 py-1.5 text-sm text-ink-gray-8 transition-colors hover:border-outline-gray-3 focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none disabled:bg-surface-gray-1 disabled:text-ink-gray-5"
		/>
	</div>
</template>
