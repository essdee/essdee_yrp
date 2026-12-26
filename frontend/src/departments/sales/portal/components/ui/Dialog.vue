<script setup>
import { computed, inject, provide } from "vue"
import {
	DialogClose,
	DialogContent,
	DialogDescription,
	DialogOverlay,
	DialogPortal,
	DialogRoot,
	DialogTitle,
} from "reka-ui"
import { portalTarget } from "@/utils/portal-target"
import Icon from "./Icon.vue"

const props = defineProps({
	title: { type: String, required: true },
	description: { type: String, default: "" },
	icon: { type: String, default: "" },
	/** Fusion's non-closable dialog: no close button, Escape or outside click (News Letter). */
	persistent: Boolean,
	size: { type: String, default: "md", validator: (value) => ["sm", "form", "md", "panel", "lg", "document", "xl", "wide", "full", "drawer"].includes(value) },
})

const open = defineModel("open", { type: Boolean, default: false })

const CENTERED = "inset-x-0 bottom-0 rounded-t-2xl md:inset-x-auto md:bottom-auto md:left-1/2 md:-translate-x-1/2 md:rounded-[14px] md:pb-0"
/** Fusion FFilterDrawer: a right drawer, 360px wide, full width on phones. */
const DRAWER = "inset-y-0 right-0 h-dvh w-[min(100vw,28rem)] border-y-0 border-r-0 shadow-[-14px_0_38px_rgba(23,23,23,0.12)] md:w-[min(92vw,360px)]"

/** Phone sheets cover the bottom navigation, as in Fusion.
 * Dialogs layer over the rail (z 1000) and under link dropdowns (1050) and toasts (1100). */
const sizes = {
	sm: "max-h-[90dvh] md:top-1/2 md:w-full md:max-w-[420px] md:-translate-y-1/2",
	form: "max-h-[90dvh] md:top-1/2 md:w-full md:max-w-[620px] md:-translate-y-1/2",
	md: "max-h-[90dvh] md:top-1/2 md:w-full md:max-w-lg md:-translate-y-1/2",
	panel: "max-h-[95dvh] md:top-1/2 md:max-h-[90dvh] md:w-[95vw] md:max-w-[800px] md:-translate-y-1/2",
	lg: "max-h-[95dvh] md:top-1/2 md:max-h-[84dvh] md:w-full md:max-w-3xl md:-translate-y-1/2",
	document: "max-h-[95dvh] md:top-1/2 md:max-h-[90dvh] md:w-[96vw] md:max-w-[1100px] md:-translate-y-1/2",
	xl: "max-h-[95dvh] md:top-[5dvh] md:h-[90dvh] md:max-h-[90dvh] md:w-[96vw] md:max-w-6xl",
	wide: "max-h-[95dvh] md:top-[5dvh] md:h-[90dvh] md:max-h-[90dvh] md:w-[96vw] md:max-w-[1200px]",
	full: "max-h-[95dvh] md:top-[4dvh] md:h-[92dvh] md:max-h-[92dvh] md:w-[98vw] md:max-w-[1500px]",
}
const SHEET_MOTION = "max-md:data-[state=open]:animate-dialog-sheet-in max-md:data-[state=closed]:animate-dialog-sheet-out"
const CENTERED_MOTION = "md:data-[state=open]:animate-dialog-in md:data-[state=closed]:animate-dialog-out"
const DRAWER_MOTION_ALL = "data-[state=open]:animate-drawer-in data-[state=closed]:animate-drawer-out"
const OVERLAY_MOTION = "data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out"
const DRAWER_OVERLAY_MOTION = "data-[state=open]:animate-drawer-fade-in data-[state=closed]:animate-drawer-fade-out"

/** A dialog opened from another one stacks above it and dims it, as in Fusion. */
const NESTING = Symbol.for("portal-dialog-level")
const level = inject(NESTING, 0)
provide(NESTING, level + 1)
const overlayStyle = { zIndex: 1010 + level * 10 }
const contentStyle = { zIndex: 1020 + level * 10 }

const isDrawer = computed(() => props.size === "drawer")
const placement = computed(() =>
	isDrawer.value ? [DRAWER, DRAWER_MOTION_ALL] : [CENTERED, sizes[props.size], SHEET_MOTION, CENTERED_MOTION],
)
/** Open with focus on the dialog itself, so the close button shows no focus ring (Fusion). */
function focusContent(event) {
	event.preventDefault()
	event.target?.focus?.()
}
</script>

<template>
	<DialogRoot v-model:open="open">
		<slot name="trigger" />
		<DialogPortal :to="portalTarget">
			<DialogOverlay class="fixed inset-0 bg-overlay" :class="isDrawer ? DRAWER_OVERLAY_MOTION : [OVERLAY_MOTION, 'backdrop-blur-[2px]']" :style="overlayStyle" />
			<DialogContent
				class="fixed flex flex-col overflow-hidden border border-outline-gray-1 bg-surface-modal pb-[env(safe-area-inset-bottom)] text-[13px] text-ink-gray-8 shadow-2xl focus:outline-none"
				:class="placement"
				:style="contentStyle"
				:data-dialog-size="size"
				@open-auto-focus="focusContent"
				@escape-key-down="persistent && $event.preventDefault()"
				@interact-outside="persistent && $event.preventDefault()"
			>
				<header v-if="isDrawer" class="flex shrink-0 items-center gap-2.5 border-b border-outline-gray-1 px-3.5 py-3">
					<span class="grid size-[30px] shrink-0 place-items-center rounded-md bg-accent-soft text-accent" aria-hidden="true">
						<Icon :name="icon || 'sliders'" :size="15" />
					</span>
					<div class="min-w-0 flex-1">
						<DialogTitle class="truncate text-lg leading-[1.4] font-semibold tracking-[-0.015em] text-ink-gray-9">{{ title }}</DialogTitle>
						<DialogDescription class="text-xs text-ink-gray-5">{{ description || "Refine the visible data" }}</DialogDescription>
					</div>
					<DialogClose
						class="grid size-8 shrink-0 place-items-center rounded-md border border-outline-gray-3 bg-surface-cards text-ink-gray-8 hover:bg-surface-gray-2 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
						aria-label="Close filters"
					>
						<Icon name="close" />
					</DialogClose>
				</header>
				<header v-else class="relative flex min-h-13 shrink-0 items-center justify-between gap-4 border-b border-outline-gray-1 px-4 pt-5 pb-3 md:pt-3.5">
					<span class="absolute top-2 left-1/2 h-1 w-8 -translate-x-1/2 rounded-full bg-surface-gray-4 md:hidden" aria-hidden="true" />
					<div class="flex min-w-0 flex-col gap-1">
						<div class="flex min-w-0 flex-wrap items-center gap-2">
							<span v-if="icon" class="grid size-7 shrink-0 place-items-center rounded-md bg-surface-gray-2 text-ink-gray-7" aria-hidden="true">
								<Icon :name="icon" :size="15" />
							</span>
							<DialogTitle class="text-[15px] leading-snug font-semibold tracking-[-0.012em] text-ink-gray-9">{{ title }}</DialogTitle>
							<slot name="header-extra" />
						</div>
						<DialogDescription v-if="description" class="text-[13px] text-ink-gray-6">
							{{ description }}
						</DialogDescription>
					</div>
					<DialogClose
						v-if="!persistent"
						class="grid size-10 shrink-0 place-items-center rounded-full border border-ink-gray-5 text-ink-gray-7 hover:bg-surface-gray-2 hover:text-ink-gray-9 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
						aria-label="Close"
					>
						<Icon name="close" :size="18" />
					</DialogClose>
				</header>
				<div class="relative min-h-0 flex-1 overflow-y-auto overscroll-contain" :class="isDrawer ? 'px-3.5 py-3' : 'p-4'" data-dialog-body>
					<slot />
				</div>
				<footer v-if="$slots.footer" class="flex shrink-0 flex-wrap justify-end gap-2 border-t border-outline-gray-1 bg-surface-gray-1 px-4 py-3">
					<slot name="footer" />
				</footer>
				<footer v-else-if="$slots.actions" class="flex shrink-0 gap-2 border-t border-outline-gray-1 bg-surface-gray-1" :class="isDrawer ? 'px-3.5 py-3' : 'justify-end px-4 py-3'">
					<slot name="actions" />
				</footer>
			</DialogContent>
		</DialogPortal>
	</DialogRoot>
</template>
