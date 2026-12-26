<script setup>
import { useId } from "vue"
import Icon from "./Icon.vue"

defineOptions({ inheritAttrs: false })

defineProps({
	label: { type: String, default: "" },
	error: { type: String, default: "" },
	type: { type: String, default: "text" },
	prefix: { type: String, default: "" },
	/** A leading icon inside the field, as Fusion's FInput `icon`. */
	icon: { type: String, default: "" },
	required: Boolean,
	/** Fusion toolbar search: 32px at 13px on every screen. */
	dense: Boolean,
})

const model = defineModel({ type: [String, Number], default: "" })
const id = useId()
</script>

<template>
	<div class="flex flex-col gap-1.5">
		<label v-if="label" :for="id" class="text-[13px] font-medium text-ink-gray-5">
			{{ label }}<span v-if="required" class="ml-0.5 text-ink-red-4" aria-hidden="true">*</span>
		</label>
		<div class="relative">
			<Icon v-if="icon" :name="icon" :size="14" class="pointer-events-none absolute top-1/2 left-2.5 z-10 -translate-y-1/2 text-ink-gray-5" />
			<span
				v-if="prefix"
				class="pointer-events-none absolute inset-y-0 left-2.5 flex items-center text-base text-ink-gray-5"
			>
				{{ prefix }}
			</span>
			<input
				:id="id"
				v-model="model"
				:type="type"
				:aria-invalid="Boolean(error) || undefined"
				:aria-describedby="error ? `${id}-error` : undefined"
				v-bind="$attrs"
				:class="[prefix && 'pl-10', icon && 'pl-8', dense ? 'h-8 pr-3' : 'h-control']"
				class="w-full rounded-sm border border-outline-gray-2 bg-surface-cards px-2 text-sm text-ink-gray-8 transition-colors hover:border-outline-gray-3 focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none disabled:bg-surface-gray-1 disabled:text-ink-gray-5 aria-invalid:border-outline-red-2"
			/>
		</div>
		<p v-if="error" :id="`${id}-error`" role="alert" class="text-xs whitespace-pre-line text-ink-red-4">
			{{ error }}
		</p>
	</div>
</template>
