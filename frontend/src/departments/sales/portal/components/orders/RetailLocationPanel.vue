<script setup>
import { computed } from "vue"
import { formatDatetime } from "@/components/list/format"
import Icon from "@/components/ui/Icon.vue"
import { formatCoordinates, openStreetMapEmbedUrl, openStreetMapLink } from "./editor"

/** Fusion "Retail order posting location" panel, including the attendance log's location text. */
const props = defineProps({
	postingDate: { type: String, default: null },
	latitude: { type: Number, default: null },
	longitude: { type: Number, default: null },
	address: { type: String, default: null },
})

const coordinates = computed(() => formatCoordinates(props.latitude, props.longitude) || "Location was not captured for this visit.")
const mapUrl = computed(() => openStreetMapEmbedUrl(props.latitude, props.longitude))
const mapLink = computed(() => openStreetMapLink(props.latitude, props.longitude))
</script>

<template>
	<section class="mt-3 overflow-hidden rounded-md border border-outline-gray-2 bg-surface-gray-1" data-retail-location>
		<div class="flex flex-wrap items-start justify-between gap-3 border-b border-outline-gray-1 bg-surface-cards p-3">
			<div class="flex min-w-0 items-start gap-2">
				<Icon name="mapPin" :size="17" class="mt-0.5 shrink-0 text-accent" />
				<div class="grid min-w-0 gap-1">
					<p class="text-sm font-medium text-ink-gray-8">Retail order posting location</p>
					<p class="text-xs text-ink-gray-5">{{ postingDate ? formatDatetime(postingDate) : "Posting time unavailable" }}</p>
				</div>
			</div>
			<a v-if="mapLink" :href="mapLink" target="_blank" rel="noopener noreferrer" class="inline-flex items-center gap-1 text-sm font-medium text-accent hover:underline">
				Open map<Icon name="externalLink" :size="13" />
			</a>
		</div>
		<div class="grid items-stretch gap-4 p-3 md:grid-cols-[minmax(13rem,0.8fr)_minmax(20rem,1.2fr)]">
			<div class="grid min-w-0 content-start gap-4">
				<div class="grid gap-1">
					<p class="text-xs text-ink-gray-5">Coordinates</p>
					<p class="text-sm leading-5 font-medium break-words text-ink-gray-8">{{ coordinates }}</p>
				</div>
				<div class="grid gap-1">
					<p class="text-xs text-ink-gray-5">Address</p>
					<p class="text-sm leading-5 font-medium break-words text-ink-gray-8">{{ address || "Address unavailable" }}</p>
				</div>
			</div>
			<iframe
				v-if="mapUrl"
				:src="mapUrl"
				title="Retail order posting map"
				loading="lazy"
				referrerpolicy="no-referrer"
				class="h-56 w-full rounded-md border border-outline-gray-2 bg-surface-cards"
			/>
		</div>
	</section>
</template>
