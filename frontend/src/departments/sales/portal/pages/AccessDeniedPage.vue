<script setup>
import { computed } from "vue"
import { useRouter } from "vue-router"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import { useBootStore } from "@/stores/boot"
import { useSessionStore } from "@/stores/session"
import { useToastStore } from "@/stores/toast"

/** Fusion AccessDenied: a signed-in user on a route their roles do not open. */
const boot = useBootStore()
const router = useRouter()
const userName = computed(() => boot.fullName || boot.user || "User")

async function logout() {
	try {
		await useSessionStore().logout()
		if (router.hasRoute?.("login")) {
			await router.replace({ name: "login" })
		} else {
			window.location.assign("/login")
		}
	} catch (error) {
		useToastStore().error("Could not log out", error.message)
	}
}
</script>

<template>
	<section class="flex min-h-[80vh] flex-col items-center justify-center p-4 text-center">
		<div class="mb-6 grid size-24 place-items-center rounded-full bg-surface-red-1 text-ink-red-4">
			<Icon name="shieldAlert" :size="48" />
		</div>
		<h1 class="mb-2 text-3xl font-bold text-ink-gray-9">Access Denied</h1>
		<p class="mb-8 max-w-md text-lg text-ink-gray-6">
			Welcome, <span class="font-semibold text-ink-gray-9">{{ userName }}</span>.<br />
			It looks like you don't have the required permissions to access this page.
		</p>
		<div class="flex w-full max-w-xs flex-col gap-4 sm:flex-row">
			<Button variant="outline" class="w-full" @click="logout">
				<Icon name="logout" :size="18" />
				Logout
			</Button>
		</div>
		<p class="mt-12 text-sm text-ink-gray-6">If you believe this is an error, please contact your system administrator.</p>
	</section>
</template>
