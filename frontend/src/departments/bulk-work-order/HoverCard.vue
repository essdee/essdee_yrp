<template>
	<span class="bulk-hover" :class="{ 'bulk-hover--open': open, 'bulk-hover--right': align === 'right' }" @mouseenter="emit('show')" @focusin="emit('show')" @mouseleave="open = false" @keydown.escape="open = false">
		<span class="bulk-hover__trigger" :tabindex="focusable ? 0 : undefined" :aria-describedby="id" @click="toggle"><slot /></span>
		<span :id="id" class="bulk-hover__card" role="tooltip"><strong v-if="title">{{ title }}</strong><slot name="card" /></span>
	</span>
</template>

<script setup>
import { ref } from "vue"

defineProps({
	title: { type: String, default: "" },
	align: { type: String, default: "left" },
	focusable: { type: Boolean, default: true },
})

const emit = defineEmits(["show"])
const id = `bulk-hover-${Math.random().toString(36).slice(2, 10)}`
const open = ref(false)

/** Touch screens have no hover: a tap on the trigger (not on a link or button inside it) shows the card. */
function toggle(event) {
	if (event.target.closest("a, button")) return
	open.value = !open.value
	if (open.value) emit("show")
}
</script>

<style scoped>
.bulk-hover { position: relative; display: inline-flex; min-width: 0; max-width: 100%; }
.bulk-hover__trigger { display: inline-flex; min-width: 0; max-width: 100%; align-items: center; border-radius: var(--erp-radius-sm); outline: none; }
.bulk-hover__trigger:focus-visible { box-shadow: var(--erp-focus-ring); }
.bulk-hover__card {
	position: absolute;
	top: calc(100% + 8px);
	left: 0;
	z-index: var(--erp-layer-dropdown);
	display: grid;
	width: max-content;
	min-width: 220px;
	max-width: min(320px, calc(100vw - 32px));
	gap: 6px;
	padding: 10px 12px;
	color: var(--erp-text-secondary);
	font-size: var(--erp-font-size-caption);
	font-weight: var(--erp-font-weight-regular);
	line-height: 1.45;
	white-space: normal;
	text-align: left;
	border: 1px solid var(--erp-border);
	border-radius: var(--erp-control-radius);
	background: var(--erp-surface);
	box-shadow: var(--erp-shadow-lg);
	opacity: 0;
	visibility: hidden;
	transform: translateY(-4px);
	transition: opacity 120ms var(--erp-ease-out), transform 120ms var(--erp-ease-out), visibility 120ms;
	pointer-events: none;
}
.bulk-hover--right .bulk-hover__card { right: 0; left: auto; }
.bulk-hover__card > strong { color: var(--erp-text); font-size: var(--erp-font-size-caption); }
.bulk-hover:hover .bulk-hover__card, .bulk-hover:focus-within .bulk-hover__card, .bulk-hover--open .bulk-hover__card { opacity: 1; visibility: visible; transform: none; pointer-events: auto; }
.bulk-hover__card :deep(dl) { display: grid; grid-template-columns: auto 1fr; gap: 4px 12px; margin: 0; }
.bulk-hover__card :deep(dt) { color: var(--erp-text-muted); }
.bulk-hover__card :deep(dd) { margin: 0; color: var(--erp-text); font-variant-numeric: tabular-nums; }
@media (prefers-reduced-motion: reduce) { .bulk-hover__card { transition: none; } }
</style>
