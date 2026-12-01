<template>
	<Popover ref="popover" class="fa-hover-popover" :dismissable="false">
		<div v-if="content" class="fa-hover-card" role="dialog" :aria-label="content.title" @mouseenter="cancelHide" @mouseleave="scheduleHide">
			<strong class="fa-hover-card__title">{{ content.title }}</strong>
			<dl>
				<template v-for="line in content.lines" :key="line.label"><dt>{{ line.label }}</dt><dd>{{ line.value }}</dd></template>
			</dl>
		</div>
	</Popover>
</template>

<script setup>
import Popover from "primevue/popover"
import { nextTick, onBeforeUnmount, ref } from "vue"

import { createHoverIntent } from "../hoverIntent.js"

/** Shared hover card for a Finishing Allocation row: `show(target, { title, lines })`. */
const popover = ref(null)
const content = ref(null)
const hover = createHoverIntent()

function show(target, next) {
	hover.show(async () => {
		if (content.value) {
			popover.value?.hide()
			await nextTick()
		}
		content.value = next
		popover.value?.show({ currentTarget: target }, target)
	})
}

const scheduleHide = () => hover.hide(() => popover.value?.hide())
const cancelHide = hover.cancelHide

onBeforeUnmount(hover.dispose)

defineExpose({ show, scheduleHide })
</script>

<style>
.fa-hover-card { display: grid; gap: 6px; min-width: 260px; color: var(--erp-text); font-size: var(--erp-font-size-table); }
.fa-hover-card__title { font-size: var(--erp-font-size-body); }
.fa-hover-card dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; margin: 0; }
.fa-hover-card dt { color: var(--erp-text-muted); }
.fa-hover-card dd { margin: 0; font-variant-numeric: tabular-nums; }
</style>
