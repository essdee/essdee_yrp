<script setup>
import { computed } from "vue"
import { Primitive } from "reka-ui"
import Spinner from "./Spinner.vue"

const props = defineProps({
	variant: {
		type: String,
		default: "subtle",
		validator: (value) => ["solid", "subtle", "outline", "ghost", "danger", "danger-outline", "warning"].includes(value),
	},
	as: { type: [String, Object], default: "button" },
	type: { type: String, default: "button" },
	loading: Boolean,
	disabled: Boolean,
	block: Boolean,
})

/** Legacy FButton: primary is the accent fill, secondary the outlined surface; ghost is the unstyled text button. */
const variants = {
	solid: "border border-accent bg-accent text-ink-white hover:border-accent-hover hover:bg-accent-hover",
	subtle: "border border-outline-gray-3 bg-surface-cards text-ink-gray-8 hover:bg-surface-gray-2",
	outline: "border border-outline-gray-3 bg-surface-cards text-ink-gray-8 hover:bg-surface-gray-2",
	ghost: "border border-transparent bg-transparent text-ink-gray-8 hover:bg-surface-gray-2",
	danger: "border border-surface-red-5 bg-surface-red-5 text-ink-white hover:bg-surface-red-6",
	"danger-outline": "border border-outline-red-2 bg-surface-cards text-ink-red-4 hover:bg-surface-red-1",
	warning: "border border-surface-amber-3 bg-surface-amber-3 text-ink-white hover:opacity-90",
}

const classes = computed(() => [
	"inline-flex min-h-8 items-center justify-center gap-1.5 rounded-md px-2.5 py-1.5 text-[13px] leading-tight font-semibold max-md:min-h-10 max-md:px-3",
	"transition-[background-color,border-color,transform] duration-150 active:translate-y-px focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent-ring",
	"disabled:pointer-events-none disabled:opacity-50",
	variants[props.variant],
	props.block && "w-full",
])
</script>

<template>
	<Primitive
		:as="as"
		:type="as === 'button' ? type : undefined"
		:disabled="as === 'button' ? disabled || loading : undefined"
		:aria-busy="loading || undefined"
		:class="classes"
	>
		<Spinner v-if="loading" :size="14" />
		<slot />
	</Primitive>
</template>
