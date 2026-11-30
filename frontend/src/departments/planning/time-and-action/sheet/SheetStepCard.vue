<template>
	<Popover ref="popover" class="ta-step-popover" :dismissable="false">
		<div v-if="content" class="ta-step-card" role="dialog" :aria-label="content.title" @mouseenter="cancelHide" @mouseleave="scheduleHide">
			<strong class="ta-step-card__title">{{ content.title }}</strong>
			<dl>
				<template v-for="line in content.lines" :key="line.label"><dt>{{ line.label }}</dt><dd>{{ line.value }}</dd></template>
			</dl>
		</div>
	</Popover>
</template>

<script setup>
import Popover from "primevue/popover"
import { nextTick, onBeforeUnmount, ref } from "vue"

import { stepCard } from "./sheetColumns.js"

/** Shared hover card for an action cell: planned, rescheduled and actual dates, diff, lead time and reason. */
const popover = ref(null)
const content = ref(null)
let showTimer = null
let hideTimer = null

function cancelHide() {
	clearTimeout(hideTimer)
}

function scheduleHide() {
	clearTimeout(showTimer)
	cancelHide()
	hideTimer = setTimeout(() => popover.value?.hide(), 150)
}

function show(target, row, action) {
	cancelHide()
	clearTimeout(showTimer)
	showTimer = setTimeout(async () => {
		const next = stepCard(row, action)
		if (!next) return
		if (content.value) {
			popover.value?.hide()
			await nextTick()
		}
		content.value = next
		popover.value?.show({ currentTarget: target }, target)
	}, 250)
}

onBeforeUnmount(() => {
	clearTimeout(showTimer)
	cancelHide()
})

defineExpose({ show, scheduleHide })
</script>

<style>
.ta-step-card { display: grid; gap: 6px; min-width: 240px; color: var(--erp-text); font-size: var(--erp-font-size-table); }
.ta-step-card__title { font-size: var(--erp-font-size-body); }
.ta-step-card dl { display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; margin: 0; }
.ta-step-card dt { color: var(--erp-text-muted); }
.ta-step-card dd { margin: 0; font-variant-numeric: tabular-nums; }
</style>
