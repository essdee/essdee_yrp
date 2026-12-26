<script setup>
import { nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue"
import Icon from "@/components/ui/Icon.vue"

/** Fusion tabs: teal active tab; each loaded tab's count shows as a plain number beside it, the active one `1000+`
 * while estimated, and a click on the estimate loads the exact count. Arrows scroll a strip wider than the screen.
 * Sizes follow the Fusion workspace: `lg` 14px (Orders, Agent, Accounts), `md` 13px and 12px on phones, `sm` 12px (Stock). */
const props = defineProps({
	tabs: { type: Array, required: true },
	counts: { type: Object, required: true },
	isApproximate: Boolean,
	size: { type: String, default: "md", validator: (value) => ["sm", "md", "lg"].includes(value) },
})

defineOptions({ inheritAttrs: false })

const emit = defineEmits(["load-exact-count"])
const active = defineModel({ type: String, required: true })
const isEstimate = (tab) => props.isApproximate && active.value === tab.key
const strip = useTemplateRef("strip")
const canScrollBack = ref(false)
const canScrollForward = ref(false)
let observer = null

const SIZES = {
	sm: "min-h-11 px-[0.8rem] text-xs font-medium",
	md: "min-h-[51px] px-2 text-xs font-semibold sm:min-h-[53px] sm:px-[18px] sm:text-sm",
	lg: "min-h-[54px] px-[18px] text-base font-semibold",
}
const arrow = "absolute inset-y-0 z-10 grid w-8 place-items-center bg-surface-cards text-ink-gray-5 hover:text-ink-gray-9 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ring"

function updateArrows() {
	const element = strip.value
	if (!element) return
	canScrollBack.value = element.scrollLeft > 1
	canScrollForward.value = element.scrollLeft + element.clientWidth < element.scrollWidth - 1
}

function scrollStrip(direction) {
	strip.value?.scrollBy({ left: direction * strip.value.clientWidth * 0.8, behavior: "smooth" })
}

/** The selected tab stays in view on a narrow strip, also when a page opens on a later tab. */
async function showActive() {
	await nextTick()
	strip.value?.querySelector("[aria-selected=true]")?.scrollIntoView?.({ block: "nearest", inline: "nearest" })
}

watch(active, showActive)

onMounted(() => {
	showActive()
	updateArrows()
	if (typeof ResizeObserver === "undefined") return
	observer = new ResizeObserver(updateArrows)
	observer.observe(strip.value)
})
onBeforeUnmount(() => observer?.disconnect())
</script>

<template>
	<div class="relative">
		<button v-if="canScrollBack" type="button" :class="[arrow, 'left-0']" aria-label="Previous tabs" tabindex="-1" @click="scrollStrip(-1)">
			<Icon name="chevronLeft" :size="18" />
		</button>
		<div ref="strip" v-bind="$attrs" role="tablist" class="flex overflow-x-auto border-b border-outline-gray-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden" @scroll.passive="updateArrows">
			<button
				v-for="tab in tabs"
				:key="tab.key"
				type="button"
				role="tab"
				:aria-selected="active === tab.key"
				class="-mb-px flex shrink-0 items-center gap-1.5 border-b-2 whitespace-nowrap transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ring in-data-[density=compact]:min-h-7.5 in-data-[density=compact]:px-2.5"
				:class="[SIZES[size], active === tab.key ? 'border-accent text-accent' : 'border-transparent text-ink-gray-5 hover:text-ink-gray-8']"
				@click="active = tab.key"
			>
				<Icon v-if="tab.icon" :name="tab.icon" :size="14" />
				{{ tab.label }}
				<span
					v-if="counts[tab.key] !== undefined"
					class="text-xs font-medium tabular-nums text-ink-gray-5"
					:class="isEstimate(tab) && 'cursor-pointer hover:underline'"
					:title="isEstimate(tab) ? 'Click to load exact count' : undefined"
					:data-tab-count="tab.key"
					@click.stop="isEstimate(tab) && emit('load-exact-count')"
				>
					{{ counts[tab.key] }}{{ isEstimate(tab) ? "+" : "" }}
				</span>
			</button>
		</div>
		<button v-if="canScrollForward" type="button" :class="[arrow, 'right-0']" aria-label="More tabs" tabindex="-1" @click="scrollStrip(1)">
			<Icon name="chevronRight" :size="18" />
		</button>
	</div>
</template>
