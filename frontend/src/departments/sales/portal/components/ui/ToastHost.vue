<script setup>
import { ToastAction, ToastClose, ToastDescription, ToastProvider, ToastRoot, ToastTitle, ToastViewport } from "reka-ui"
import { useToastStore } from "@/stores/toast"
import Icon from "./Icon.vue"

const toastStore = useToastStore()

/** Fusion (PrimeVue) toast: tinted tone background and border, leading icon, title in the tone colour. */
const tones = {
	neutral: { icon: "info", box: "border-outline-gray-modals", ink: "text-ink-gray-9" },
	info: { icon: "info", box: "border-surface-blue-3/40 bg-linear-to-r from-surface-blue-1 to-surface-blue-1", ink: "text-ink-blue-3" },
	success: { icon: "check", box: "border-surface-green-3/40 bg-linear-to-r from-surface-green-1 to-surface-green-1", ink: "text-ink-green-3" },
	warning: { icon: "warning", box: "border-surface-amber-3/40 bg-linear-to-r from-surface-amber-1 to-surface-amber-1", ink: "text-ink-amber-3" },
	error: { icon: "alert", box: "border-outline-red-2 bg-linear-to-r from-surface-red-1 to-surface-red-1", ink: "text-ink-red-4" },
}
</script>

<template>
	<ToastProvider swipe-direction="right">
		<ToastRoot
			v-for="toast in toastStore.toasts"
			:key="toast.id"
			:duration="toast.duration"
			:class="tones[toast.tone].box"
			class="flex items-start gap-3 rounded-xl border glass p-4 shadow-glass data-[state=open]:animate-toast-in data-[state=closed]:animate-toast-out data-[swipe=cancel]:translate-x-0 data-[swipe=cancel]:transition-[translate] data-[swipe=cancel]:duration-200 data-[swipe=end]:translate-x-[var(--reka-toast-swipe-end-x)] data-[swipe=move]:translate-x-[var(--reka-toast-swipe-move-x)]"
			data-toast
			:data-tone="toast.tone"
			@update:open="(open) => !open && toastStore.dismiss(toast.id)"
		>
			<Icon :name="tones[toast.tone].icon" :size="24" class="shrink-0" :class="tones[toast.tone].ink" />
			<div class="flex min-w-0 flex-1 flex-col gap-1">
				<ToastTitle class="text-[14px] leading-snug font-bold break-words" :class="tones[toast.tone].ink">{{ toast.title }}</ToastTitle>
				<ToastDescription v-if="toast.message" class="text-xs leading-relaxed break-words whitespace-pre-line text-ink-gray-6">
					{{ toast.message }}
				</ToastDescription>
				<ToastAction
					v-if="toast.action"
					:alt-text="toast.action.label"
					class="mt-1 self-start text-xs font-semibold text-ink-gray-8 underline-offset-2 hover:underline max-sm:min-h-11"
					@click="toast.action.onClick"
				>
					{{ toast.action.label }}
				</ToastAction>
			</div>
			<ToastClose
				class="-mt-1 -mr-1 grid size-7 shrink-0 place-items-center rounded-full text-ink-gray-5 hover:bg-surface-gray-3 focus-visible:ring-2 focus-visible:ring-outline-gray-3 focus-visible:outline-none"
				aria-label="Close"
			>
				<Icon name="close" :size="14" />
			</ToastClose>
		</ToastRoot>
		<ToastViewport
			class="fixed inset-x-0 top-0 z-[1100] flex flex-col gap-2 p-4 pt-[calc(1rem+env(safe-area-inset-top))] outline-none sm:inset-x-auto sm:right-0 sm:w-[32rem] sm:max-w-full sm:pt-5"
		/>
	</ToastProvider>
</template>
