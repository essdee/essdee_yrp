<script setup>
import { computed, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from "vue"
import Button from "@/components/ui/Button.vue"
import { useBootStore } from "@/stores/boot"
import { MAX_SCALE, MIN_SCALE, SCALE_STEP, buildPrintDocument, clampScale, getFitScale, getPageWidth } from "./print"

/** Rendered print format in a sandboxed frame (no scripts) with the legacy zoom and Fit controls. */
const props = defineProps({
	html: { type: String, required: true },
	printStyle: { type: String, default: "" },
	label: { type: String, default: "Invoice" },
})

const viewport = useTemplateRef("viewport")
const frame = useTemplateRef("frame")
const scale = ref(1)
const isFit = ref(true)
const frameHeight = ref(1200)
const pageWidth = computed(() => getPageWidth(props.html))
const boot = useBootStore()
const source = computed(() => buildPrintDocument(props.html, props.printStyle, boot.printCss))
let observer = null
let frameObserver = null

function fit() {
	isFit.value = true
	if (viewport.value?.clientWidth) scale.value = getFitScale(viewport.value.clientWidth, pageWidth.value)
}

function zoom(delta) {
	isFit.value = false
	scale.value = clampScale(scale.value + delta)
}

function measure() {
	const page = frame.value?.contentDocument?.documentElement
	if (page?.scrollHeight) frameHeight.value = page.scrollHeight
}

function onFrameLoad() {
	measure()
	frameObserver?.disconnect()
	const body = frame.value?.contentDocument?.body
	if (!body || typeof ResizeObserver === "undefined") return
	frameObserver = new ResizeObserver(measure)
	frameObserver.observe(body)
}

onMounted(() => {
	fit()
	if (typeof ResizeObserver === "undefined") return
	observer = new ResizeObserver(() => isFit.value && fit())
	observer.observe(viewport.value)
})
onBeforeUnmount(() => {
	observer?.disconnect()
	frameObserver?.disconnect()
})
watch(() => props.html, fit)
</script>

<template>
	<div class="flex min-h-0 flex-1 flex-col gap-3" data-print-preview>
		<div class="flex flex-wrap items-center justify-between gap-2.5">
			<div class="flex flex-wrap gap-2">
				<slot name="actions" />
			</div>
			<div
				class="ml-auto inline-flex items-center gap-1.5 rounded-md border border-outline-gray-2 bg-surface-gray-1 p-1"
				:aria-label="`${label} preview zoom`"
				data-zoom-controls
			>
				<Button variant="outline" :aria-label="`Zoom ${label.toLowerCase()} preview out`" :disabled="scale <= MIN_SCALE" @click="zoom(-SCALE_STEP)">−</Button>
				<span class="min-w-13 text-center text-xs font-semibold text-ink-gray-6 tabular-nums" aria-live="polite" data-zoom-scale>
					{{ Math.round(scale * 100) }}%
				</span>
				<Button variant="outline" :aria-label="`Zoom ${label.toLowerCase()} preview in`" :disabled="scale >= MAX_SCALE" @click="zoom(SCALE_STEP)">+</Button>
				<Button
					:variant="isFit ? 'solid' : 'outline'"
					:aria-pressed="isFit"
					:aria-label="`Fit ${label.toLowerCase()} preview to available width`"
					@click="fit"
				>
					Fit
				</Button>
			</div>
		</div>
		<div
			ref="viewport"
			class="print-viewport h-[62dvh] min-h-72 overflow-auto overscroll-contain rounded-lg border border-outline-gray-2 md:h-auto md:flex-1"
			data-print-viewport
		>
			<div class="w-max min-w-full p-2 sm:p-4">
				<div class="mx-auto" :style="{ width: `${pageWidth}px`, zoom: scale }">
					<iframe
						ref="frame"
						:title="`${label} print preview`"
						sandbox="allow-same-origin"
						:srcdoc="source"
						class="block rounded-lg border border-outline-gray-2 bg-white shadow-lg"
						:style="{ width: `${pageWidth}px`, height: `${frameHeight}px` }"
						data-print-frame
						@load="onFrameLoad"
					/>
				</div>
			</div>
		</div>
	</div>
</template>

<style scoped>
.print-viewport {
	background:
		linear-gradient(45deg, color-mix(in srgb, var(--outline-gray-3) 22%, transparent) 25%, transparent 25%) 0 0 / 1rem 1rem,
		linear-gradient(-45deg, color-mix(in srgb, var(--outline-gray-3) 22%, transparent) 25%, transparent 25%) 0 0 / 1rem 1rem,
		var(--surface-gray-1);
}
</style>
