<script setup>
import { computed, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from "reka-ui"
import { isNavPathActive, splitBottomNavigation } from "@/components/layout/bottom-nav"
import { RELAY_DASHBOARD_LINK, RELAY_LINK } from "@/components/layout/relay"
import Icon from "@/components/ui/Icon.vue"
import { useMediaQuery } from "@/composables/useMediaQuery"
import { useBootStore } from "@/stores/boot"
import { portalTarget } from "@/utils/portal-target"
import { isWorkspaceInLayout } from "../../router/departmentLock.js"
import { getPermittedPortalNavItems } from "./portalCards.js"
import { SALES_DENSITY_OPTIONS, salesPortalDensity, setSalesPortalDensity } from "./portalDensity.js"

/** Phone-only Sales bottom navigation (<768px), mirroring /partner's four primary tabs + More sheet. */
const route = useRoute()
const router = useRouter()
const boot = useBootStore()
const isMoreOpen = ref(false)
const isDesktop = useMediaQuery("(min-width: 768px)")
watch(isDesktop, (desktop) => {
	if (desktop) isMoreOpen.value = false
})

const navigation = computed(() =>
	getPermittedPortalNavItems().filter((item) => isWorkspaceInLayout({ to: router.resolve(item.to).path })),
)
const split = computed(() => splitBottomNavigation(navigation.value))
const isActive = (item) => isNavPathActive(route.path, router.resolve(item.to).path)
const hasMoreItems = computed(() => split.value.overflow.length > 0 || boot.canOpenRelay || split.value.tabs.length > 0)
const isMoreActive = computed(() => isMoreOpen.value || split.value.overflow.some(isActive))
const density = salesPortalDensity

function chooseDensity(value) {
	setSalesPortalDensity(value)
}

const tab = "relative flex min-w-14 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ring"
const active = "font-semibold text-accent before:absolute before:top-0 before:left-1/2 before:h-0.5 before:w-8 before:-translate-x-1/2 before:rounded-full before:bg-accent"
const sheetItem = "flex min-h-11 w-full items-center gap-3 rounded-[0.625rem] px-3 py-2.5 text-left text-base hover:bg-accent-soft hover:text-accent"
</script>

<template>
	<nav
		v-if="split.tabs.length || hasMoreItems"
		aria-label="Main"
		class="fixed inset-x-0 bottom-0 z-[90] flex h-[calc(3.5rem+env(safe-area-inset-bottom))] border-t border-outline-gray-1 glass pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(23,23,23,0.06)] md:hidden"
		data-sales-bottom-nav
	>
		<RouterLink v-for="item in split.tabs" :key="item.name" v-slot="{ href, navigate }" :to="item.to" custom>
			<a :href="href" :class="[tab, isActive(item) ? active : 'text-ink-gray-5']" :aria-current="isActive(item) ? 'page' : undefined" @click="navigate">
				<Icon :name="item.icon" :size="20" class="block" />
				<span class="max-w-full truncate px-1">{{ item.label }}</span>
			</a>
		</RouterLink>
		<button
			v-if="hasMoreItems"
			type="button"
			:class="[tab, isMoreActive ? active : 'text-ink-gray-5']"
			aria-haspopup="dialog"
			:aria-expanded="isMoreOpen"
			@click="isMoreOpen = true"
		>
			<Icon name="more" :size="20" class="block" />
			<span>More</span>
		</button>
	</nav>
	<DialogRoot v-if="!isDesktop && hasMoreItems" v-model:open="isMoreOpen">
		<DialogPortal :to="portalTarget">
			<DialogOverlay class="fixed inset-0 z-[950] bg-overlay backdrop-blur-[2px] data-[state=open]:animate-backdrop-in data-[state=closed]:animate-backdrop-out md:hidden" />
			<DialogContent
				class="fixed inset-x-0 bottom-0 z-[960] max-h-[min(78dvh,42rem)] overflow-y-auto overscroll-contain rounded-t-2xl border border-b-0 border-outline-gray-1 glass pb-[env(safe-area-inset-bottom)] shadow-[0_-20px_48px_rgba(23,23,23,0.18)] focus:outline-none data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out md:hidden"
				data-more-sheet
			>
				<div class="flex justify-center pt-3 pb-2" aria-hidden="true"><span class="h-1 w-8 rounded-full bg-surface-gray-4" /></div>
				<div class="flex items-center justify-between gap-3 border-b border-outline-gray-1 px-4 pb-3">
					<DialogTitle class="truncate text-[15px] font-semibold text-ink-gray-9">More Sales workspaces</DialogTitle>
					<button type="button" class="grid size-8 place-items-center rounded-md text-ink-gray-5 hover:bg-surface-gray-2" aria-label="Close" @click="isMoreOpen = false">
						<Icon name="close" :size="18" />
					</button>
				</div>
				<div v-if="split.overflow.length" class="border-b border-outline-gray-1 px-2 py-1.5">
					<RouterLink v-for="item in split.overflow" :key="item.name" v-slot="{ href, navigate }" :to="item.to" custom>
						<a
							:href="href"
							:class="[sheetItem, isActive(item) ? 'bg-accent-soft font-semibold text-accent' : 'text-ink-gray-5']"
							:aria-current="isActive(item) ? 'page' : undefined"
							@click="navigate($event), (isMoreOpen = false)"
						>
							<Icon :name="item.icon" :size="19" />
							{{ item.label }}
						</a>
					</RouterLink>
				</div>
				<div v-if="boot.canOpenRelay" class="border-b border-outline-gray-1 px-2 py-1.5">
					<a :href="RELAY_LINK.href" target="_blank" rel="noopener" :class="sheetItem" class="text-ink-gray-5" data-relay-link @click="isMoreOpen = false">
						<Icon :name="RELAY_LINK.icon" :size="19" />{{ RELAY_LINK.label }}
					</a>
					<RouterLink :to="RELAY_DASHBOARD_LINK.to" :class="sheetItem" class="text-ink-gray-5" data-relay-dashboard-link @click="isMoreOpen = false">
						<Icon :name="RELAY_DASHBOARD_LINK.icon" :size="19" />{{ RELAY_DASHBOARD_LINK.label }}
					</RouterLink>
				</div>
				<div class="px-2 py-2" role="group" aria-label="Display density" data-density-group>
					<p class="px-3 pb-1 text-[10px] font-bold tracking-[0.06em] text-ink-gray-5 uppercase">Display density</p>
					<button
						v-for="option in SALES_DENSITY_OPTIONS"
						:key="option.value"
						type="button"
						role="menuitemradio"
						:aria-checked="density === option.value"
						:data-density-option="option.value"
						class="flex min-h-11 w-full items-center justify-between rounded-[0.625rem] px-3 py-2 text-left hover:bg-surface-gray-2 aria-checked:bg-surface-gray-2 focus-visible:outline-none"
						@click="chooseDensity(option.value)"
					>
						<span class="flex flex-col">
							<span class="text-base text-ink-gray-9">{{ option.label }}</span>
							<span class="text-xs text-ink-gray-5">{{ option.meta }}</span>
						</span>
						<Icon v-if="density === option.value" name="check" :size="16" class="text-accent" />
					</button>
				</div>
			</DialogContent>
		</DialogPortal>
	</DialogRoot>
</template>
