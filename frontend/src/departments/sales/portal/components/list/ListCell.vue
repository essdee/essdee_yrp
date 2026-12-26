<script setup>
import { computed } from "vue"
import LinkTitle from "@/components/ui/LinkTitle.vue"
import CustomerName from "@/components/customer/CustomerName.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { formatCell, getCustomerProps, getIndicatorColor, isCustomerColumn } from "./format"

const props = defineProps({
	column: { type: Object, required: true },
	row: { type: Object, required: true },
	showSecondary: { type: Boolean, default: true },
	rowIndex: { type: Number, default: 0 },
})

const text = computed(() => (props.column.type === "index" ? String(props.rowIndex + 1) : formatCell(props.column, props.row)))
const secondary = computed(() => {
	const value = props.showSecondary && props.column.secondaryField && props.row[props.column.secondaryField]
	return value && value !== text.value ? value : ""
})
const target = computed(() => (props.column.route && text.value ? props.column.route(props.row) : null))
/** Fusion document links: teal bold, with an optional second line such as "Sheet 745"; `struck` rows
 * (a cancelled stock entry, a disabled item) show red and struck through. */
const subtitle = computed(() => (props.showSecondary && props.column.subtitle?.(props.row)) || "")
const isStruck = computed(() => Boolean(props.column.struck?.(props.row)))
</script>

<template>
	<CustomerName
		v-if="isCustomerColumn(column)"
		v-bind="getCustomerProps(column, row)"
		:show-id="showSecondary"
	/>
	<LinkTitle v-else-if="column.type === 'link' && column.doctype && !target" :doctype="column.doctype" :value="row[column.fieldname]" />
	<IndicatorPill
		v-else-if="column.type === 'status' && text"
		:label="text"
		:color="getIndicatorColor(column, column.labels ? row[column.fieldname] : text)"
	/>
	<RouterLink
		v-else-if="target"
		:to="target"
		:aria-label="column.routeLabel?.(row)"
		class="truncate rounded-xs text-ink-gray-8 underline decoration-outline-gray-3 underline-offset-4 hover:text-ink-gray-9 focus-visible:ring-2 focus-visible:ring-outline-gray-3 focus-visible:outline-none"
		@click.stop
		@keydown.enter.stop
	>
		<LinkTitle v-if="column.type === 'link' && column.doctype" :doctype="column.doctype" :value="row[column.fieldname]" />
		<template v-else>{{ text }}</template>
	</RouterLink>
	<span v-else-if="column.link" class="flex min-w-0 max-w-full flex-col" data-document-link>
		<span class="truncate font-semibold" :class="isStruck ? 'text-ink-red-4 line-through' : 'text-accent'" :data-struck="isStruck || undefined">{{ text }}</span>
		<span v-if="subtitle" class="truncate text-xs text-ink-gray-6">{{ subtitle }}</span>
	</span>
	<span v-else class="inline-flex min-w-0 max-w-full gap-1.5" :class="column.thumbnail ? 'items-center gap-2' : 'items-baseline'">
		<template v-if="column.thumbnail">
			<img v-if="row[column.thumbnail]" :src="row[column.thumbnail]" alt="" loading="lazy" class="size-8 shrink-0 rounded object-cover" data-thumbnail />
			<span v-else class="size-8 shrink-0 rounded bg-surface-gray-2" />
		</template>
		<span class="truncate" :class="isStruck && 'text-ink-red-4 line-through'" :data-struck="isStruck || undefined">{{ text }}</span>
		<span v-if="secondary" class="truncate text-sm text-ink-gray-5">{{ secondary }}</span>
	</span>
</template>
