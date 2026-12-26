<script setup>
import { useRoute } from "vue-router"
import AppSidebar from "@/components/layout/AppSidebar.vue"
import BottomNav from "@/components/layout/BottomNav.vue"
import PasskeyOfferDialog from "@/components/layout/PasskeyOfferDialog.vue"

/** `meta.bare` pages (Home, Not found) sit on the canvas without the white page, as in Fusion. */
const route = useRoute()
</script>

<template>
	<div class="flex h-dvh overflow-hidden bg-canvas" data-shell>
		<AppSidebar />
		<!-- Fusion frame: a grey canvas around one white page that scrolls inside itself, so sticky headers meet its top edge. -->
		<main class="h-dvh min-w-0 flex-1 overflow-hidden p-gutter pb-nav [scrollbar-gutter:stable] md:ml-16 md:pb-gutter">
			<div class="relative mx-auto h-full w-full max-w-[1880px] overflow-x-hidden overflow-y-auto" :class="!route.meta.bare && 'bg-surface-cards'" data-page>
				<RouterView />
			</div>
		</main>
		<BottomNav />
		<PasskeyOfferDialog />
	</div>
</template>
