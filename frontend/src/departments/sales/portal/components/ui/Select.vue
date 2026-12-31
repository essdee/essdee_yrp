<script setup>
import { useId } from "vue"
import Icon from "./Icon.vue"

defineOptions({ inheritAttrs: false })

defineProps({
	label: { type: String, default: "" },
	options: { type: Array, required: true },
	placeholder: { type: String, default: "" },
	required: Boolean,
	/** Drop the blank first option when a value must always stay picked (e.g. a month filter). */
	noBlank: Boolean,
	error: { type: String, default: "" },
})

const model = defineModel({ type: String, default: "" })
const id = useId()
</script>

<template>
	<div class="flex flex-col gap-1.5">
		<label v-if="label" :for="id" class="text-[13px] font-medium text-ink-gray-5">
			{{ label }}<span v-if="required" class="ml-0.5 text-ink-red-4" aria-hidden="true">*</span>
		</label>
		<div class="relative">
			<select
				:id="id"
				v-model="model"
				v-bind="$attrs"
				:aria-invalid="Boolean(error) || undefined"
				class="h-control w-full appearance-none rounded-sm border border-outline-gray-2 bg-surface-cards pr-7 pl-2 text-sm text-ink-gray-8 transition-colors hover:border-outline-gray-3 focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none disabled:bg-surface-gray-1 disabled:text-ink-gray-5 aria-invalid:border-outline-red-2"
				:class="!model && 'text-ink-gray-4'"
			>
				<option v-if="!noBlank" value="">{{ placeholder }}</option>
				<option v-for="option in options" :key="option.value ?? option" :value="option.value ?? option">{{ option.label ?? option }}</option>
			</select>
			<Icon
				name="chevronDown"
				:size="14"
				class="pointer-events-none absolute top-1/2 right-2 -translate-y-1/2 text-ink-gray-5"
			/>
		</div>
		<p v-if="error" role="alert" class="text-xs text-ink-red-4">{{ error }}</p>
	</div>
</template>
