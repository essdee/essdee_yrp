<script setup>
import { RouterLink, useRouter } from "vue-router"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import { getLandingRoute } from "@/router/guards"

const landing = getLandingRoute(useRouter())
</script>

<template>
	<section class="grid min-h-[70vh] place-items-center p-6 text-center">
		<div class="max-w-md">
			<div class="mx-auto mb-5 grid size-20 place-items-center rounded-full bg-accent/10 text-accent">
				<Icon name="searchX" :size="38" />
			</div>
			<h1 class="text-2xl font-semibold text-ink-gray-9">Page not found</h1>
			<p class="mt-2 text-base text-ink-gray-5">This address does not match a Fusion workspace or document.</p>
			<Button :as="RouterLink" variant="solid" :to="landing" class="mt-6">
				<Icon name="home" :size="16" />
				Back to workspace
			</Button>
		</div>
	</section>
</template>
