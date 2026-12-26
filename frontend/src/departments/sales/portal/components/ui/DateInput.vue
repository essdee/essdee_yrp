<script setup>
import { parseDate } from "@internationalized/date"
import {
	DatePickerCalendar,
	DatePickerCell,
	DatePickerCellTrigger,
	DatePickerContent,
	DatePickerField,
	DatePickerGrid,
	DatePickerGridBody,
	DatePickerGridHead,
	DatePickerGridRow,
	DatePickerHeadCell,
	DatePickerHeader,
	DatePickerHeading,
	DatePickerInput,
	DatePickerNext,
	DatePickerPrev,
	DatePickerRoot,
	DatePickerTrigger,
} from "reka-ui"
import { computed, useId } from "vue"
import { portalTarget } from "@/utils/portal-target"
import Icon from "./Icon.vue"

/** Fusion FDateInput: DD-MM-YYYY segments with a calendar, limited to `min`..`max` (ISO dates). */
const props = defineProps({
	label: { type: String, default: "" },
	error: { type: String, default: "" },
	min: { type: String, default: "" },
	max: { type: String, default: "" },
	required: Boolean,
})

const model = defineModel({ type: String, default: "" })
const id = useId()
const toDate = (value) => (value ? parseDate(value) : undefined)
const value = computed({
	get: () => toDate(model.value),
	set: (date) => (model.value = date ? date.toString() : ""),
})
</script>

<template>
	<div class="flex flex-col gap-1.5">
		<label v-if="label" :for="id" class="text-[13px] font-medium text-ink-gray-5">
			{{ label }}<span v-if="required" class="ml-0.5 text-ink-red-4" aria-hidden="true">*</span>
		</label>
		<DatePickerRoot :id="id" v-model="value" locale="en-GB" granularity="day" :min-value="toDate(min)" :max-value="toDate(max)" :required="required">
			<DatePickerField
				v-slot="{ segments }"
				:aria-invalid="Boolean(error) || undefined"
				class="flex h-control w-full items-center rounded-sm border border-outline-gray-2 bg-surface-cards px-2 text-sm text-ink-gray-8 tabular-nums focus-within:border-accent focus-within:ring-2 focus-within:ring-accent-soft aria-invalid:border-outline-red-2"
			>
				<template v-for="item in segments" :key="item.part">
					<DatePickerInput v-if="item.part === 'literal'" :part="item.part" class="text-ink-gray-5">{{ item.value === "/" ? "-" : item.value }}</DatePickerInput>
					<DatePickerInput v-else :part="item.part" class="rounded-sm px-0.5 outline-none focus:bg-accent-soft data-[placeholder]:text-ink-gray-4">{{ item.value }}</DatePickerInput>
				</template>
				<DatePickerTrigger class="ml-auto rounded-sm p-1 text-ink-gray-5 hover:bg-surface-gray-2" aria-label="Open calendar">
					<Icon name="calendar" :size="14" />
				</DatePickerTrigger>
			</DatePickerField>
			<DatePickerContent :portal="portalTarget ? { to: portalTarget } : undefined" :side-offset="4" class="z-[3000] rounded-md border border-outline-gray-2 bg-surface-cards p-3 shadow-lg">
				<DatePickerCalendar v-slot="{ weekDays, grid }">
					<DatePickerHeader class="flex items-center justify-between">
						<DatePickerPrev class="rounded-sm p-1 hover:bg-surface-gray-2" aria-label="Previous month"><Icon name="chevronLeft" :size="14" /></DatePickerPrev>
						<DatePickerHeading class="text-sm font-medium text-ink-gray-8" />
						<DatePickerNext class="rounded-sm p-1 hover:bg-surface-gray-2" aria-label="Next month"><Icon name="chevronRight" :size="14" /></DatePickerNext>
					</DatePickerHeader>
					<DatePickerGrid v-for="month in grid" :key="month.value.toString()" class="mt-2 border-collapse">
						<DatePickerGridHead>
							<DatePickerGridRow class="flex">
								<DatePickerHeadCell v-for="day in weekDays" :key="day" class="w-8 text-center text-xs text-ink-gray-5">{{ day }}</DatePickerHeadCell>
							</DatePickerGridRow>
						</DatePickerGridHead>
						<DatePickerGridBody>
							<DatePickerGridRow v-for="(week, index) in month.rows" :key="index" class="flex">
								<DatePickerCell v-for="day in week" :key="day.toString()" :date="day">
									<DatePickerCellTrigger
										:day="day"
										:month="month.value"
										class="flex size-8 items-center justify-center rounded-sm text-sm text-ink-gray-8 hover:bg-surface-gray-2 data-[disabled]:pointer-events-none data-[disabled]:opacity-30 data-[outside-view]:text-ink-gray-4 data-[selected]:bg-accent data-[selected]:text-ink-white data-[today]:font-semibold"
									/>
								</DatePickerCell>
							</DatePickerGridRow>
						</DatePickerGridBody>
					</DatePickerGrid>
				</DatePickerCalendar>
			</DatePickerContent>
		</DatePickerRoot>
		<p v-if="error" :id="`${id}-error`" role="alert" class="text-xs text-ink-red-4">{{ error }}</p>
	</div>
</template>
