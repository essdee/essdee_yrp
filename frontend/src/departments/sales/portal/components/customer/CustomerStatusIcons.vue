<script setup>
import { computed } from "vue"
import Icon from "@/components/ui/Icon.vue"
import { STATUS_ICONS, getStatusIcon } from "./status"

const props = defineProps({
	credit: { type: Object, default: null },
	payment: { type: Object, default: null },
	large: Boolean,
	/** Fusion lists draw the fixed status colour; only the hover card uses the Credit Settings range colour. */
	rangeColors: Boolean,
})

function getIcon(kind, status) {
	const icon = getStatusIcon(status)
	return { kind, ...icon, color: props.rangeColors ? icon.color : STATUS_ICONS[icon.key].color }
}

const icons = computed(() => [getIcon("Credit", props.credit), getIcon("Payment", props.payment)])
</script>

<template>
	<span class="inline-flex shrink-0 items-center" :class="large ? 'gap-1.5' : 'gap-[0.2rem]'" data-status-icons>
		<span
			v-for="icon in icons"
			:key="icon.kind"
			role="img"
			class="inline-flex shrink-0 items-center justify-center"
			:class="large ? 'size-7 rounded-md' : 'size-5 rounded-xs'"
			:style="{ backgroundColor: `${icon.color}${large ? '15' : '18'}`, color: icon.color }"
			:aria-label="`${icon.kind}: ${icon.label}`"
			:title="`${icon.kind}: ${icon.label}`"
			:data-status="icon.key"
		>
			<Icon :name="icon.glyph" :size="large ? 16 : 12" :stroke-width="2" />
		</span>
	</span>
</template>
