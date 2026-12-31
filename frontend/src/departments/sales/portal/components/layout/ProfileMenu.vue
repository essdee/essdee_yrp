<script setup>
import { computed, ref, watch } from "vue"
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from "reka-ui"
import { useRouter } from "vue-router"
import Icon from "@/components/ui/Icon.vue"
import { hasPasskeyLogin } from "@/auth/passkey"
import PasskeysDialog from "./PasskeysDialog.vue"
import { useBootStore } from "@/stores/boot"
import { useSessionStore } from "@/stores/session"
import { useToastStore } from "@/stores/toast"
import { getDensity, setDensity } from "@/utils/document"
import { themePreference, toggleTheme } from "@/utils/theme"

/** Legacy sidebar profile popover: identity, display density, theme toggle, passkeys and logout. */
defineProps({ expanded: Boolean })

const boot = useBootStore()
const session = useSessionStore()
const toast = useToastStore()
const router = useRouter()
const isOpen = defineModel("open", { type: Boolean, default: false })
const density = ref(getDensity())
const isDark = computed(() => themePreference.value === "dark")
const hasPasskeys = ref(false)
const isPasskeysOpen = ref(false)

/** Ask once, on the first open, whether the server serves passkeys. */
const stopCapabilityWatch = watch(isOpen, async (opened) => {
	if (!opened) return
	stopCapabilityWatch()
	hasPasskeys.value = await hasPasskeyLogin()
})

function openPasskeys() {
	isOpen.value = false
	isPasskeysOpen.value = true
}

const densities = [
	{ value: "compact", label: "Compact", meta: "More rows" },
	{ value: "comfortable", label: "Comfortable", meta: "More space" },
]

function chooseDensity(value) {
	setDensity(value)
	density.value = value
}

function switchTheme() {
	toggleTheme()
	isOpen.value = false
}

async function logout() {
	isOpen.value = false
	try {
		await session.logout()
		await router.replace({ name: "login" })
	} catch (error) {
		toast.error("Could not log out", error.message)
	}
}

const item = "flex w-full items-center gap-2.5 rounded-[0.4rem] px-2.5 py-2 text-left text-base hover:bg-surface-gray-2 focus-visible:bg-surface-gray-2 focus-visible:outline-none"
</script>

<template>
	<PopoverRoot v-model:open="isOpen">
		<PopoverTrigger
			class="pointer-events-auto m-2 flex items-center gap-2.5 rounded-[0.625rem] border border-outline-gray-1 bg-surface-gray-1 p-[0.45rem] text-left focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
			:aria-label="`Account menu for ${session.user}`"
			data-profile-button
		>
			<span class="grid size-7 shrink-0 place-items-center rounded-full bg-accent-soft text-accent" aria-hidden="true">
				<Icon name="user" :size="17" />
			</span>
			<span class="flex min-w-0 flex-col sidebar-label" :class="expanded ? 'translate-x-0 opacity-100' : '-translate-x-[5px] opacity-0'">
				<span class="max-w-40 truncate text-[11px] font-semibold text-ink-gray-9">{{ boot.fullName || session.user }}</span>
				<span class="text-xs text-ink-gray-5">Account</span>
			</span>
		</PopoverTrigger>
		<PopoverPortal>
			<PopoverContent
				side="top"
				align="start"
				:side-offset="6"
				class="z-[1100] w-56 overflow-hidden rounded-[0.625rem] border border-outline-gray-1 bg-surface-cards text-ink-gray-8 shadow-lg"
				data-profile-menu
			>
				<div class="border-b border-outline-gray-1 p-3">
					<p class="truncate text-[15px] font-semibold text-ink-gray-9">{{ boot.fullName || session.user }}</p>
					<p class="truncate text-xs text-ink-gray-5">{{ session.user }}</p>
				</div>
				<div class="p-[0.3rem]">
					<div class="mb-[0.3rem] border-b border-outline-gray-1 pb-[0.3rem]" role="group" aria-label="Display density">
						<p class="px-2.5 pt-1.5 pb-1 text-[10px] font-bold tracking-[0.06em] text-ink-gray-5 uppercase">Display density</p>
						<button
							v-for="option in densities"
							:key="option.value"
							type="button"
							role="menuitemradio"
							:aria-checked="density === option.value"
							class="flex w-full items-center justify-between rounded-[0.4rem] px-2.5 py-[0.45rem] text-left hover:bg-surface-gray-2 aria-checked:bg-surface-gray-2 focus-visible:outline-none"
							@click="chooseDensity(option.value)"
						>
							<span class="flex flex-col">
								<span class="text-base text-ink-gray-9">{{ option.label }}</span>
								<span class="text-xs text-ink-gray-9">{{ option.meta }}</span>
							</span>
							<Icon v-if="density === option.value" name="check" :size="15" class="text-accent" />
						</button>
					</div>
					<button type="button" :class="item" @click="switchTheme">
						<Icon :name="isDark ? 'sun' : 'moon'" class="text-ink-gray-5" />
						{{ isDark ? "Light Mode" : "Dark Mode" }}
					</button>
					<button v-if="hasPasskeys" type="button" :class="item" data-passkeys-menu @click="openPasskeys">
						<Icon name="lock" class="text-ink-gray-5" />
						Passkeys
					</button>
					<button type="button" :class="item" class="text-ink-red-4" @click="logout">
						<Icon name="logout" />
						Logout
					</button>
				</div>
			</PopoverContent>
		</PopoverPortal>
	</PopoverRoot>
	<PasskeysDialog v-model:open="isPasskeysOpen" />
</template>
