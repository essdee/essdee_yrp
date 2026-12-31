<script setup>
import { computed } from "vue"
import { formatDatetime } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import { toSqlDatetime } from "./crc"

/** Fusion CrcEditorHeader: Item, dates, Lot and basis with Fetch Item Details (new) or Refresh; once the
 * grid shows, Pcs Per Box, Plan Qty, Is Final Ratio, Manually Round and Last Fetched. */
const props = defineProps({
	header: { type: Object, required: true },
	isNew: Boolean,
	hasTable: Boolean,
	isFetching: Boolean,
})
const emit = defineEmits(["field", "fetch", "refresh", "plan-qty", "calculation-based-on", "manually-round", "final-ratio"])

const BASES = ["Sales", "Order", "Order Received"]
const lastFetched = computed(() => (props.header.last_fetched ? formatDatetime(toSqlDatetime(new Date(props.header.last_fetched))) : "---"))
const canFetch = computed(() => Boolean(props.header.item && props.header.start_date && props.header.end_date))
/** Fusion's field labels: 11px uppercase semibold, on the labels the inputs render. */
const FIELDS = "[&>div>label]:text-[11px] [&>div>label]:font-semibold [&>div>label]:tracking-wide [&>div>label]:uppercase"
const field = (name) => ({ modelValue: props.header[name] || "", "onUpdate:modelValue": (value) => emit("field", name, value) })
</script>

<template>
	<div class="border-b border-outline-gray-1 bg-surface-cards px-4 py-3 max-md:px-3" data-crc-header>
		<div class="grid grid-cols-[repeat(auto-fit,minmax(min(100%,11rem),1fr))] items-end gap-3 lg:grid-cols-6" :class="FIELDS">
			<LinkInput v-bind="field('item')" doctype="Item" label="Item" placeholder="Search item" query-key="template" :disabled="!isNew" />
			<Input v-bind="field('start_date')" type="date" label="Start Date" />
			<Input v-bind="field('end_date')" type="date" label="End Date" />
			<Input v-bind="field('lot')" label="Lot" placeholder="Lot" />
			<Select :model-value="header.calculation_based_on" label="Calculation Based On" :options="BASES" @update:model-value="emit('calculation-based-on', $event)" />
			<Button v-if="isNew && !hasTable" variant="solid" class="w-full" :loading="isFetching" :disabled="!canFetch" data-crc-fetch @click="emit('fetch')">
				<Icon name="download" :size="14" />Fetch Item Details
			</Button>
			<Button v-else variant="outline" class="w-full" :loading="isFetching" data-crc-refresh @click="emit('refresh')"><Icon name="refresh" :size="14" />Refresh</Button>
		</div>
		<div
			v-if="hasTable"
			class="mt-3 grid grid-cols-[repeat(auto-fit,minmax(min(100%,9rem),1fr))] items-end gap-3 lg:grid-cols-[minmax(8rem,10rem)_minmax(8rem,10rem)_minmax(9rem,1fr)_minmax(10rem,1fr)_minmax(15rem,2fr)]"
			:class="FIELDS"
		>
			<Input :model-value="String(header.pcs_per_box)" label="Pcs Per Box" disabled />
			<Input :model-value="String(header.plan_qty)" type="number" min="0" label="Plan Qty" data-crc-plan-qty @update:model-value="emit('plan-qty', $event)" />
			<label class="flex h-control items-center gap-2 text-sm text-ink-gray-8">
				<input type="checkbox" class="checkbox" :checked="header.is_final_ratio" data-crc-final @change="emit('final-ratio', $event.target.checked)" />Is Final Ratio
			</label>
			<label class="flex h-control items-center gap-2 text-sm text-ink-gray-8">
				<input type="checkbox" class="checkbox" :checked="header.is_manually_round" data-crc-manual-round @change="emit('manually-round', $event.target.checked)" />Manually Round
			</label>
			<span class="flex h-control items-center gap-1 text-[11px] text-ink-gray-5">
				<Icon name="calendar" :size="12" />Last Fetched:<span class="font-medium text-ink-gray-8 tabular-nums">{{ lastFetched }}</span>
			</span>
		</div>
	</div>
</template>
