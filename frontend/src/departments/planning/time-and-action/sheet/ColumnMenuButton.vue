<template>
	<span class="column-menu-button">
		<span v-if="level" class="column-menu-button__sort" :aria-label="`Sorted ${level.direction === 'asc' ? 'A to Z' : 'Z to A'}${sorts.length > 1 ? `, level ${level.index}` : ''}`">
			<i class="pi" :class="level.direction === 'asc' ? 'pi-arrow-up' : 'pi-arrow-down'" aria-hidden="true" /><b v-if="sorts.length > 1">{{ level.index }}</b>
		</span>
		<button
			type="button"
			class="column-menu-button__trigger"
			:class="{ 'is-filtered': filtered, 'is-sorted': Boolean(level) }"
			draggable="false"
			aria-haspopup="dialog"
			:aria-label="`Sort and filter ${label}${filtered ? ' (filtered)' : ''}`"
			@pointerdown.stop
			@click.stop="emit('open', $event.currentTarget)"
		><i class="pi" :class="filtered ? 'pi-filter-fill' : 'pi-chevron-down'" aria-hidden="true" /></button>
	</span>
</template>

<script setup>
import { computed } from "vue"

import { sortLevel } from "./sheetFilters.js"

/** Header sort arrow with its level number, and the Excel-style menu trigger; highlighted while the column is filtered. */
const props = defineProps({
	columnKey: { type: String, required: true },
	label: { type: String, default: "" },
	filters: { type: Object, required: true },
	sorts: { type: Array, required: true },
})
const emit = defineEmits(["open"])
const level = computed(() => sortLevel(props.sorts, props.columnKey))
const filtered = computed(() => Boolean(props.filters[props.columnKey]))
</script>

<style>
.column-menu-button { display: inline-flex; flex: none; align-items: center; gap: 2px; margin-left: auto; }
.column-menu-button__sort { display: inline-flex; align-items: center; gap: 1px; color: var(--erp-accent); font-size: 11px; }
.column-menu-button__sort .pi { font-size: 10px; }
.column-menu-button__trigger { display: inline-flex; align-items: center; justify-content: center; width: 18px; height: 18px; padding: 0; border: 1px solid transparent; border-radius: 4px; background: none; color: var(--erp-text-muted); cursor: pointer; }
.column-menu-button__trigger .pi { font-size: 9px; }
.column-menu-button__trigger:hover { border-color: var(--erp-border); background: var(--erp-surface); color: var(--erp-text); }
.column-menu-button__trigger:focus-visible { outline: 2px solid var(--erp-accent); outline-offset: 1px; }
.column-menu-button__trigger.is-filtered { border-color: var(--erp-accent); background: var(--erp-accent); color: var(--erp-surface); }
</style>
