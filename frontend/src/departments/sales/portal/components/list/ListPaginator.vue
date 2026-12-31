<script setup>
import { computed, onBeforeUnmount } from "vue"
import Icon from "@/components/ui/Icon.vue"
import { clampPage, getPageCount, getRangeText } from "./pagination"

const PAGE_INPUT_DELAY = 500

/** Fusion paginator bar: `1-50 of 2090` with first, previous, page input, next and last; first and last are
 * desktop only. An estimated total (`1000+`) offers "Load exact count" and keeps Last off until then. */
const props = defineProps({
	pageLength: { type: Number, required: true },
	shown: { type: Number, required: true },
	total: { type: Number, default: null },
	isApproximate: Boolean,
	isCounting: Boolean,
	disabled: Boolean,
	countBounded: Boolean,
})

const emit = defineEmits(["load-exact-count"])
const page = defineModel("page", { type: Number, required: true })
const pageCount = computed(() => getPageCount(props.total, props.pageLength, { ...props, page: page.value }))
const rangeText = computed(() => getRangeText({ ...props, page: page.value }))
const controls = computed(() => [
	{ label: "First page", icon: "chevronsLeft", target: 1, isDesktopOnly: true },
	{ label: "Previous page", icon: "chevronLeft", target: page.value - 1 },
	{ label: "Page", isPageInput: true },
	{ label: "Next page", icon: "chevronRight", target: page.value + 1 },
	{ label: "Last page", icon: "chevronsRight", target: pageCount.value, isDesktopOnly: true, needsExactCount: true, title: props.isApproximate ? "Load exact count first" : "Last page" },
])
const isOff = (control) =>
	props.disabled || control.target < 1 || (control.target > pageCount.value && !(props.countBounded && props.isApproximate)) || control.target === page.value || (control.needsExactCount && props.isApproximate)
let inputTimer = null

/** Fusion clamps a typed page to 1, and to the last page only once the count is exact. */
function go(target) {
	clearTimeout(inputTimer)
	const next = clampPage(target, props.isApproximate ? Infinity : pageCount.value)
	if (next !== page.value) page.value = next
}

function goFromInput(input) {
	go(input.value)
	input.value = page.value
}

/** Typing jumps after a 500 ms pause; Enter and blur jump at once. */
function goLater(input) {
	clearTimeout(inputTimer)
	if (input.value !== "") inputTimer = setTimeout(() => goFromInput(input), PAGE_INPUT_DELAY)
}

onBeforeUnmount(() => clearTimeout(inputTimer))
</script>

<template>
	<nav class="flex flex-wrap items-center justify-between gap-2 rounded-b-lg bg-surface-gray-1 px-3 py-2 text-sm text-ink-gray-6" aria-label="Pagination">
		<p class="tabular-nums" aria-live="polite" data-list-count>{{ rangeText }}</p>
		<div class="flex items-center gap-1">
			<template v-for="control in controls" :key="control.label">
				<label v-if="control.isPageInput" class="flex items-center gap-1 px-1 tabular-nums">
					<span class="sr-only">{{ control.label }}</span>
					<input
						class="h-7 w-12 rounded-sm border border-outline-gray-2 bg-surface-white text-center text-ink-gray-9 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
						type="number"
						min="1"
						:max="isApproximate && countBounded ? undefined : pageCount"
						:value="page"
						:disabled="disabled"
						@input="goLater($event.target)"
						@keydown.enter="goFromInput($event.target)"
						@blur="goFromInput($event.target)"
					/>
					<button
						v-if="isApproximate"
						type="button"
						class="rounded-xs underline decoration-dotted underline-offset-2 hover:text-ink-gray-9 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
						title="Load exact count"
						:disabled="disabled || isCounting"
						@click="emit('load-exact-count')"
					>
						/ {{ pageCount }}+
					</button>
					<span v-else>/ {{ pageCount }}</span>
				</label>
				<button
					v-else
					type="button"
					class="size-8 place-items-center rounded-md text-ink-gray-5 hover:bg-surface-gray-2 hover:text-ink-gray-9 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none disabled:pointer-events-none disabled:opacity-35"
					:class="control.isDesktopOnly ? 'hidden md:grid' : 'grid'"
					:aria-label="control.label"
					:title="control.title"
					:disabled="isOff(control)"
					@click="go(control.target)"
				>
					<Icon :name="control.icon" :size="16" />
				</button>
			</template>
		</div>
	</nav>
</template>
