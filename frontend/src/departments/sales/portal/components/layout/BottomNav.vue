<script setup>
import { computed, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"
import { DialogContent, DialogOverlay, DialogPortal, DialogRoot, DialogTitle } from "reka-ui"
import { useMediaQuery } from "@/composables/useMediaQuery"
import { hasPasskeyLogin } from "@/auth/passkey"
import PasskeysDialog from "./PasskeysDialog.vue"
import Icon from "@/components/ui/Icon.vue"
import { useNavigation } from "@/composables/useNavigation"
import { useBootStore } from "@/stores/boot"
import { useSessionStore } from "@/stores/session"
import { themePreference, toggleTheme } from "@/utils/theme"
import { isNavPathActive, splitBottomNavigation } from "./bottom-nav"
import { RELAY_DASHBOARD_LINK, RELAY_LINK } from "./relay"

/** Legacy Fusion bottom bar: four tabs and a More sheet with the rest, the theme toggle and logout. */
const route = useRoute()
const router = useRouter()
const boot = useBootStore()
const session = useSessionStore()
const navigation = useNavigation()
const isMoreOpen = ref(false)
const isDesktop = useMediaQuery("(min-width: 768px)")
const hasPasskeys = ref(false)
const isPasskeysOpen = ref(false)
watch(isDesktop, (desktop) => { if (desktop) isMoreOpen.value = false })
const stopCapabilityWatch = watch(isMoreOpen, async (open) => {
	if (!open) return
	stopCapabilityWatch()
	hasPasskeys.value = await hasPasskeyLogin()
})
const split = computed(() => splitBottomNavigation(navigation.value))
const isDark = computed(() => themePreference.value === "dark")
/** One rule for tabs, More items and More itself: the page is under the item's path (so editor pages count too). */
const isActive = (item) => isNavPathActive(route.path, router.resolve(item.to).path)
const isMoreActive = computed(() => isMoreOpen.value || split.value.overflow.some(isActive))

async function logout() {
	isMoreOpen.value = false
	await session.logout()
	await router.replace({ name: "login" })
}

const tab = "relative flex min-w-14 flex-1 flex-col items-center justify-center gap-0.5 text-[10px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-ring"
const active = "font-semibold text-accent before:absolute before:top-0 before:left-1/2 before:h-0.5 before:w-8 before:-translate-x-1/2 before:rounded-full before:bg-accent"
const sheetItem = "flex min-h-11 w-full items-center gap-3 rounded-[0.625rem] px-3 py-2.5 text-left text-base hover:bg-accent-soft hover:text-accent"
</script>

<template>
	<nav
		aria-label="Main"
		class="fixed inset-x-0 bottom-0 z-[900] flex h-[calc(3.5rem+env(safe-area-inset-bottom))] border-t border-outline-gray-1 glass pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(23,23,23,0.06)] md:hidden"
	>
		<RouterLink v-for="item in split.tabs" :key="item.name" v-slot="{ href, navigate }" :to="item.to" custom>
			<a :href="href" :class="[tab, isActive(item) ? active : 'text-ink-gray-5']" :aria-current="isActive(item) ? 'page' : undefined" @click="navigate">
				<Icon :name="item.icon" :size="20" class="block" />
				<span class="max-w-full truncate px-1">{{ item.label }}</span>
			</a>
		</RouterLink>
		<button type="button" :class="[tab, isMoreActive ? active : 'text-ink-gray-5']" aria-haspopup="dialog" :aria-expanded="isMoreOpen" @click="isMoreOpen = true">
			<Icon :name="split.overflow.length ? 'more' : 'user'" :size="20" class="block" />
			{{ split.overflow.length ? "More" : "Account" }}
		</button>
	</nav>
	<DialogRoot v-if="!isDesktop" v-model:open="isMoreOpen">
		<DialogPortal>
			<DialogOverlay class="fixed inset-0 z-[950] bg-overlay backdrop-blur-[2px] data-[state=open]:animate-backdrop-in data-[state=closed]:animate-backdrop-out md:hidden" />
			<DialogContent
				class="fixed inset-x-0 bottom-0 z-[960] max-h-[min(78dvh,42rem)] overflow-y-auto overscroll-contain rounded-t-2xl border border-b-0 border-outline-gray-1 glass pb-[env(safe-area-inset-bottom)] shadow-[0_-20px_48px_rgba(23,23,23,0.18)] focus:outline-none data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out md:hidden"
				data-more-sheet
			>
				<div class="flex justify-center pt-3 pb-2" aria-hidden="true"><span class="h-1 w-8 rounded-full bg-surface-gray-4" /></div>
				<div class="flex items-center gap-3 border-b border-outline-gray-1 px-4 pb-3">
					<span class="grid size-9 shrink-0 place-items-center rounded-[0.625rem] bg-accent-soft text-accent"><Icon name="user" :size="20" /></span>
					<div class="flex min-w-0 flex-1 flex-col">
						<DialogTitle class="truncate text-[15px] font-semibold text-ink-gray-9">{{ boot.fullName || session.user }}</DialogTitle>
						<span class="truncate text-xs text-ink-gray-5">{{ session.user }}</span>
					</div>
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
				<div class="px-2 py-1.5">
					<a v-if="boot.canOpenRelay" :href="RELAY_LINK.href" target="_blank" rel="noopener" :class="sheetItem" class="text-ink-gray-5" data-relay-link @click="isMoreOpen = false">
						<Icon :name="RELAY_LINK.icon" :size="19" />{{ RELAY_LINK.label }}
					</a>
					<RouterLink v-if="boot.canOpenRelay" :to="RELAY_DASHBOARD_LINK.to" :class="sheetItem" class="text-ink-gray-5" data-relay-dashboard-link @click="isMoreOpen = false">
						<Icon :name="RELAY_DASHBOARD_LINK.icon" :size="19" />{{ RELAY_DASHBOARD_LINK.label }}
					</RouterLink>
					<button type="button" :class="sheetItem" class="text-ink-gray-5" @click="toggleTheme">
						<Icon :name="isDark ? 'sun' : 'moon'" :size="19" />
						{{ isDark ? "Light Mode" : "Dark Mode" }}
					</button>
					<button v-if="hasPasskeys" type="button" :class="sheetItem" data-passkeys-menu @click="isMoreOpen = false; isPasskeysOpen = true">
						<Icon name="lock" :size="19" />Passkeys
					</button>
					<div class="mx-3 my-1 h-px bg-outline-gray-1" />
					<button type="button" :class="sheetItem" class="text-ink-red-4 hover:bg-surface-red-1 hover:text-ink-red-4" @click="logout">
						<Icon name="logout" :size="19" />
						Logout
					</button>
				</div>
			</DialogContent>
		</DialogPortal>
	</DialogRoot>
	<PasskeysDialog v-model:open="isPasskeysOpen" />
</template>
