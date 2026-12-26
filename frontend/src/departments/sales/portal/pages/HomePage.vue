<script setup>
import { computed } from "vue"
import NavigationTile from "@/components/home/NavigationTile.vue"
import { formatToday, getFirstName, getGreeting, getHomeGroups } from "@/components/home/home"
import { useNavigation } from "@/composables/useNavigation"
import { useBootStore } from "@/stores/boot"
import { useSessionStore } from "@/stores/session"

const boot = useBootStore()
const session = useSessionStore()
const navigation = useNavigation()
const now = new Date()
const groups = computed(() => getHomeGroups(navigation.value))
</script>

<template>
	<section class="flex min-h-full flex-col gap-4 p-[clamp(0.75rem,2vw,1.5rem)] max-sm:gap-2.5 max-sm:p-0" data-home>
		<header
			class="relative flex flex-col items-start justify-between gap-4 mx-auto w-full max-w-[92rem] overflow-hidden rounded-b-2xl border border-[color-mix(in_srgb,var(--accent)_18%,var(--outline-gray-1))] bg-[radial-gradient(circle_at_88%_16%,color-mix(in_srgb,var(--accent)_12%,transparent),transparent_32%),linear-gradient(135deg,var(--surface-cards),color-mix(in_srgb,var(--accent-soft)_34%,var(--surface-cards)))] p-5 after:pointer-events-none after:absolute after:-top-24 after:-right-16 after:size-52 after:rounded-full after:border after:border-[color-mix(in_srgb,var(--accent)_12%,transparent)] sm:min-h-38 sm:flex-row sm:items-end sm:rounded-2xl sm:p-9"
		>
			<div class="flex max-w-2xl flex-col gap-1.5">
				<span class="text-[13px] font-medium tracking-[0.08em] text-accent uppercase">{{ boot.branding.appName }} workspace</span>
				<h1 class="text-2xl leading-[1.35] font-semibold tracking-[-0.025em] text-ink-gray-9">{{ getGreeting(now.getHours()) }}, {{ getFirstName(boot.fullName, session.user) }}</h1>
				<p class="text-base text-ink-gray-5">Continue sales, fulfilment and partner work from one focused workspace.</p>
			</div>
			<div class="relative z-10 flex w-full flex-col gap-0.5 rounded-xl border border-outline-gray-1 bg-[color-mix(in_srgb,var(--surface-cards)_84%,transparent)] px-3.5 py-3 backdrop-blur-md sm:w-auto sm:min-w-48">
				<span class="text-xs text-ink-gray-5">Today</span>
				<span class="text-[15px] font-semibold text-ink-gray-9">{{ formatToday(now) }}</span>
			</div>
		</header>

		<div class="mx-auto grid w-full max-w-[92rem] grid-cols-1 gap-4 max-sm:gap-2.5 max-sm:px-2.5 max-sm:pb-4 lg:grid-cols-2">
			<section v-if="!groups.length" class="rounded-lg border border-outline-gray-2 bg-surface-cards p-4 lg:col-span-2" data-home-empty>
				<h2 class="text-lg font-semibold text-ink-gray-9">Web access is not enabled for this account</h2>
				<p class="mt-1 text-base text-ink-gray-6">Distributor and Retailer accounts use the mobile app. Sign in there to continue. If you also need staff access, contact your administrator.</p>
			</section>
			<section
				v-for="group in groups"
				:key="group.key"
				class="flex min-w-0 flex-col gap-3 rounded-2xl border border-outline-gray-1 bg-[color-mix(in_srgb,var(--surface-cards)_93%,transparent)] p-3 sm:p-4"
				:data-home-group="group.key"
			>
				<div class="flex flex-col gap-0.5 px-0.5">
					<h2 class="text-[15px] font-semibold text-ink-gray-9">{{ group.title }}</h2>
					<p class="text-xs text-ink-gray-5">{{ group.description }}</p>
				</div>
				<div class="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
					<NavigationTile
						v-for="link in group.links"
						:key="link.name"
						:to="link.to"
						:title="link.label"
						:description="link.description"
						:icon="link.icon"
					/>
				</div>
			</section>
		</div>
	</section>
</template>
