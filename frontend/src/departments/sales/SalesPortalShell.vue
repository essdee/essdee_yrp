<script setup>
import { computed, defineAsyncComponent, onBeforeUnmount, onErrorCaptured, onMounted, provide, ref } from "vue"
import { RouterView, routerKey, useRoute, useRouter } from "vue-router"
import { notifyError } from "@/api/notify"
import { useCustomerLiveUpdates } from "@/components/customer/live"
import Spinner from "@/components/ui/Spinner.vue"
import ToastHost from "@/components/ui/ToastHost.vue"
import { useMediaQuery } from "@/composables/useMediaQuery"
import { createPortalRouterProxy } from "@/router/sales-route-names"
import { useBootStore } from "@/stores/boot"
import { PORTAL_CONTAINER_ID, setPortalContainer } from "@/utils/portal-target"
import { ensurePartnerBoot, isPartnerBootLoaded, isPartnerInstalled } from "./portalBoot.js"
import { readSalesPortalDensity, salesPortalDensity } from "./portalDensity.js"
import { markSalesPortalReady } from "./portalReadiness.js"
import { syncPartnerSession } from "./portalSession.js"
import "@/styles/web-portal.css"

const NewsLetterDialog = defineAsyncComponent(() => import("@/components/layout/NewsLetterDialog.vue").then((m) => m.default))
const SalesBottomNav = defineAsyncComponent(() => import("./SalesBottomNav.vue").then((m) => m.default))

const route = useRoute()
const hostRouter = useRouter()
provide(routerKey, createPortalRouterProxy(hostRouter))

const boot = useBootStore()
salesPortalDensity.value = readSalesPortalDensity()
const density = salesPortalDensity
const popupContainer = ref(null)
const loading = ref(!isPartnerBootLoaded())
const bootError = ref("")
const partnerAvailable = computed(() => isPartnerInstalled())
const isMobile = useMediaQuery("(max-width: 767px)")
const showBottomNav = computed(() => partnerAvailable.value && !loading.value && !bootError.value && !route.meta.bare)
const showNewsLetters = computed(() => partnerAvailable.value && !loading.value && !bootError.value && boot.hasNewsLetters)

useCustomerLiveUpdates()

onErrorCaptured((error) => {
	notifyError(error)
	return false
})

async function loadBoot({ force = false } = {}) {
	if (!partnerAvailable.value) {
		loading.value = false
		return
	}
	if (!force && isPartnerBootLoaded()) {
		syncPartnerSession(boot)
		loading.value = false
		bootError.value = ""
		return
	}
	loading.value = true
	bootError.value = ""
	try {
		const loaded = await ensurePartnerBoot({ force })
		if (loaded) syncPartnerSession(loaded)
	} catch (error) {
		bootError.value = error?.message || "Unable to load Sales portal permissions."
	} finally {
		loading.value = false
	}
}

let readyFallbackTimer = null

onMounted(() => {
	setPortalContainer(popupContainer.value)
	if (isPartnerBootLoaded()) syncPartnerSession(boot)
	else loadBoot()
	// Ensure non-list Sales portal pages (editors, access-denied, report tabs) still hydrate the sidebar promptly.
	const delay = !partnerAvailable.value || bootError.value ? 0 : route.meta?.workspace ? 400 : 200
	readyFallbackTimer = setTimeout(markSalesPortalReady, delay)
})

onBeforeUnmount(() => {
	clearTimeout(readyFallbackTimer)
	setPortalContainer(null)
})
</script>

<template>
	<div class="sales-portal sales-portal-shell" :class="showBottomNav && 'sales-portal-shell--has-bottom-nav'" :data-density="density" data-shell>
		<div class="sales-portal-frame">
			<div
				class="relative mx-auto h-full w-full max-w-[1880px] overflow-x-hidden overflow-y-auto"
				:class="!route.meta.bare && 'bg-surface-cards'"
				data-page
			>
				<div v-if="!partnerAvailable" class="flex h-full items-center justify-center p-6 text-center text-sm text-ink-gray-6">
					Sales portal is not installed on this site.
				</div>
				<div v-else-if="loading" class="flex h-full items-center justify-center gap-2 p-6 text-sm text-ink-gray-5">
					<Spinner />
					<span>Loading Sales workspace…</span>
				</div>
				<div v-else-if="bootError" class="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
					<p class="text-sm text-ink-red-4">{{ bootError }}</p>
					<button
						type="button"
						class="rounded-md border border-outline-gray-2 bg-surface-cards px-3 py-1.5 text-sm font-medium text-ink-gray-8 hover:bg-surface-gray-2"
						@click="loadBoot({ force: true })"
					>
						Retry
					</button>
				</div>
				<RouterView v-else />
			</div>
		</div>
		<SalesBottomNav v-if="showBottomNav && isMobile" />
		<NewsLetterDialog v-if="showNewsLetters" />
		<ToastHost />
		<Teleport to="body">
			<div :id="PORTAL_CONTAINER_ID" ref="popupContainer" class="sales-portal" :data-density="density" />
		</Teleport>
	</div>
</template>
