<script setup>
import { TooltipContent, TooltipPortal, TooltipProvider, TooltipRoot, TooltipTrigger } from "reka-ui"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import { useMediaQuery } from "@/composables/useMediaQuery"
import { portalTarget } from "@/utils/portal-target"

defineOptions({ inheritAttrs: false })

/** An icon-only toolbar button; `label` is its tooltip and accessible name, `count` a small accent badge.
 * The tooltip shows on mouse hover or keyboard focus only: never on touch screens, nor on the focus a closed dialog gives back. */
defineProps({
	icon: { type: String, required: true },
	label: { type: String, required: true },
	variant: { type: String, default: "outline" },
	count: { type: Number, default: 0 },
	loading: Boolean,
	disabled: Boolean,
})
const isTouch = useMediaQuery("(hover: none)")
</script>

<template>
	<TooltipProvider :delay-duration="300" :disabled="isTouch" ignore-non-keyboard-focus>
		<TooltipRoot>
			<TooltipTrigger as-child>
				<Button v-bind="$attrs" :variant="variant" :loading="loading" :disabled="disabled" :aria-label="label" class="relative shrink-0 !px-2" data-icon-button>
					<Icon v-if="!loading" :name="icon" :size="15" />
					<span
						v-if="count"
						class="absolute -top-1.5 -right-1.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-ink-white tabular-nums"
						data-icon-button-count
					>
						{{ count }}
					</span>
				</Button>
			</TooltipTrigger>
			<TooltipPortal :to="portalTarget">
				<TooltipContent :side-offset="6" class="z-[1100] rounded-sm bg-ink-gray-9 px-2 py-1 text-xs font-medium text-surface-cards shadow-md" data-icon-button-tooltip>
					{{ label }}
				</TooltipContent>
			</TooltipPortal>
		</TooltipRoot>
	</TooltipProvider>
</template>
