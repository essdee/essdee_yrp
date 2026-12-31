<script setup>
import { computed, ref } from "vue"
import { storeToRefs } from "pinia"
import { useNavigation } from "@/composables/useNavigation"
import { useBootStore } from "@/stores/boot"
import AppLogo from "./AppLogo.vue"
import NavLink from "./NavLink.vue"
import ProfileMenu from "./ProfileMenu.vue"
import { RELAY_DASHBOARD_LINK, RELAY_LINK } from "./relay"

/** Legacy Fusion rail: 4rem of icons that expands to 15rem over the content on hover or focus. */
const navigation = useNavigation()
const { branding, canOpenRelay } = storeToRefs(useBootStore())
const hovered = ref(false)
/** The rail stays open while its profile menu is open, as in Fusion. */
const isMenuOpen = ref(false)
const expanded = computed(() => hovered.value || isMenuOpen.value)
let closeTimer = null

function expand() {
	clearTimeout(closeTimer)
	hovered.value = true
}

function collapse() {
	clearTimeout(closeTimer)
	closeTimer = setTimeout(() => (hovered.value = false), 120)
}

function onFocusOut(event) {
	if (!event.currentTarget.contains(event.relatedTarget)) collapse()
}
</script>

<template>
	<aside
		class="fixed top-0 left-0 z-[1000] hidden h-dvh flex-col overflow-hidden border-r border-outline-gray-1 glass text-ink-gray-8 transition-[width,box-shadow] duration-[280ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:flex"
		:class="expanded ? 'w-60 shadow-[14px_0_36px_rgba(23,23,23,0.09)]' : 'pointer-events-none w-16 shadow-[8px_0_30px_rgba(23,23,23,0.025)]'"
		:data-expanded="expanded"
		data-sidebar
		@mouseenter="expand"
		@mouseleave="collapse"
		@focusin="expand"
		@focusout="onFocusOut"
	>
		<RouterLink
			:to="{ name: 'home' }"
			class="pointer-events-auto flex min-h-16 shrink-0 items-center gap-[0.7rem] border-b border-outline-gray-1 px-3.5 focus-visible:outline-none"
			aria-label="Home"
		>
			<span class="grid size-9 shrink-0 place-items-center overflow-hidden rounded-[0.625rem] bg-accent text-base font-bold text-ink-white shadow-[0_5px_14px_var(--accent-ring)]">
				<AppLogo variant="mark" class="size-full bg-ink-white p-1">{{ branding.appName.charAt(0) }}</AppLogo>
			</span>
			<span class="truncate text-[13px] font-semibold whitespace-nowrap sidebar-label" :class="expanded ? 'opacity-100' : '-translate-x-[5px] opacity-0'">
				{{ branding.appName }}
			</span>
		</RouterLink>
		<nav aria-label="Main" class="min-h-0 flex-1 overflow-x-hidden overflow-y-auto px-2 py-3 [scrollbar-width:none]">
			<NavLink v-for="item in navigation" :key="item.name" :item="item" :expanded="expanded" />
		</nav>
		<div v-if="canOpenRelay" class="shrink-0 px-2" data-relay-link>
			<NavLink :item="RELAY_LINK" :expanded="expanded" />
			<NavLink :item="RELAY_DASHBOARD_LINK" :expanded="expanded" data-relay-dashboard-link />
		</div>
		<ProfileMenu v-model:open="isMenuOpen" :expanded="expanded" />
	</aside>
</template>
