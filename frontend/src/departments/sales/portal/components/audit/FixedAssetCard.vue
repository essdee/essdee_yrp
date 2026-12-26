<script setup>
import { computed } from "vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { getStatusColor } from "@/config/status"

/** Clean, scannable Asset Verification tile for both mobile (1-column) and desktop (multi-column grid).
 * Never mutates or moves on a single tap — tapping opens the Asset Verification & Edit Dialog;
 * tapping an existing thumbnail zooms the photo cleanly. */
const props = defineProps({
	asset: { type: Object, required: true },
	isSaving: Boolean,
})
const emit = defineEmits(["open", "view-photo"])

const ACCENT_BORDER = {
	Found: "border-l-ink-green-3",
	Moved: "border-l-ink-blue-3",
	"Not Found": "border-l-ink-red-4",
	"Damaged / Scrap": "border-l-ink-orange-3",
}

const bookQty = computed(() => Number(props.asset.qty ?? 1) || 1)
const isInTransit = computed(() => props.asset.asset_status === "In Transit")
const hasResult = computed(() => Boolean(props.asset.result && props.asset.result !== "Pending"))
const qtyDiff = computed(() => (hasResult.value ? Number(props.asset.qty_diff ?? 0) : 0))
const makeModel = computed(() => [props.asset.make, props.asset.model].filter(Boolean).join(" · "))
const borderClass = computed(() => ACCENT_BORDER[props.asset.result] || "border-l-outline-gray-3")
const proofCount = computed(() => (Array.isArray(props.asset.photos) ? props.asset.photos.length : 0))
const commentCount = computed(() => (Array.isArray(props.asset.comments) ? props.asset.comments.length : 0))
const showMappingBadge = computed(() => props.asset.mapping_status === "New Code" || props.asset.mapping_status === "Unmapped")
const hasFooterMeta = computed(
	() =>
		(props.asset.result === "Moved" && Boolean(props.asset.new_location)) ||
		Boolean(props.asset.remark) ||
		proofCount.value > 0 ||
		commentCount.value > 0 ||
		Boolean(props.asset.checked_by_name) ||
		isInTransit.value,
)

function openTile() {
	emit("open", props.asset)
}

function zoomThumbnail() {
	if (!props.asset.image) return
	emit("view-photo", {
		url: props.asset.image,
		name: props.asset.image.split("/").pop() || `${props.asset.asset_code}.jpg`,
	})
}
</script>

<template>
	<article
		role="button"
		tabindex="0"
		:aria-label="`Open verification for ${asset.asset_code} ${asset.asset_name || ''}`.trim()"
		class="group relative flex h-full cursor-pointer flex-col justify-between gap-2 rounded-lg border border-outline-gray-2 border-l-4 bg-surface-cards p-3 text-left shadow-xs transition-colors hover:border-outline-gray-4 hover:bg-surface-gray-1/40 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
		:class="borderClass"
		:data-fixed-asset="asset.item"
		@click="openTile"
		@keydown.enter.prevent="openTile"
		@keydown.space.prevent="openTile"
	>
		<div class="flex flex-col gap-2">
			<header class="flex items-start gap-2.5">
				<button
					v-if="asset.image"
					type="button"
					class="relative block size-12 shrink-0 overflow-hidden rounded-md border border-outline-gray-2 bg-surface-gray-1 focus-visible:ring-2 focus-visible:ring-accent-ring focus-visible:outline-none"
					:aria-label="`View photo of ${asset.asset_code}`"
					data-fixed-asset-thumbnail
					@click.stop="zoomThumbnail"
				>
					<img :src="asset.image" :alt="asset.asset_name || asset.asset_code" class="size-full object-cover" loading="lazy" />
					<span class="pointer-events-none absolute inset-0 grid place-items-center bg-black/35 text-white opacity-0 transition-opacity hover:opacity-100">
						<Icon name="eye" :size="14" />
					</span>
				</button>
				<div
					v-else
					class="grid size-12 shrink-0 place-items-center rounded-md border border-outline-gray-2 bg-surface-gray-1 text-ink-gray-4"
					data-fixed-asset-thumbnail-empty
				>
					<Icon name="package" :size="20" />
				</div>

				<div class="min-w-0 flex-1">
					<div class="flex items-start justify-between gap-1.5">
						<p class="truncate text-sm font-semibold text-ink-gray-9 tabular-nums" data-fixed-asset-code>
							{{ asset.asset_code }}
						</p>
						<div class="flex shrink-0 items-center gap-1">
							<Spinner v-if="isSaving" :size="14" />
							<IndicatorPill
								v-if="isInTransit"
								label="In Transit"
								color="orange"
								data-fixed-asset-in-transit
							/>
							<IndicatorPill
								:label="asset.result || 'Pending'"
								:color="getStatusColor('EYP Asset Verification Result', asset.result || 'Pending')"
								data-fixed-asset-result
							/>
						</div>
					</div>
					<p class="mt-0.5 line-clamp-2 text-sm leading-snug text-ink-gray-8" data-fixed-asset-name>
						{{ asset.asset_name || "No name" }}
					</p>
				</div>
			</header>

			<div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-ink-gray-6">
				<span
					v-if="asset.asset_type"
					class="inline-flex items-center rounded-sm bg-surface-gray-2 px-1.5 py-0.5 text-[11px] font-medium text-ink-gray-7"
					data-fixed-asset-type
				>
					{{ asset.asset_type }}
				</span>
				<span
					v-if="showMappingBadge"
					class="inline-flex items-center rounded-sm px-1.5 py-0.5 text-[11px] font-medium"
					:class="asset.mapping_status === 'New Code' ? 'bg-surface-blue-1 text-ink-blue-3' : 'bg-surface-amber-1 text-ink-amber-4'"
					data-fixed-asset-mapping
				>
					{{ asset.mapping_status }}
				</span>
				<span v-if="makeModel" class="truncate" data-fixed-asset-make>{{ makeModel }}</span>
				<span v-if="asset.serial_no" class="font-medium text-ink-gray-7 tabular-nums" data-fixed-asset-serial>S/N {{ asset.serial_no }}</span>
				<span class="tabular-nums" data-fixed-asset-qty>Qty {{ bookQty }}</span>
				<span v-if="qtyDiff !== 0" class="font-semibold text-ink-amber-4 tabular-nums" data-fixed-asset-qty-diff>
					Diff {{ qtyDiff > 0 ? `-${qtyDiff}` : `+${Math.abs(qtyDiff)}` }}
				</span>
			</div>
		</div>

		<footer
			v-if="hasFooterMeta"
			class="flex flex-col gap-1 border-t border-outline-gray-1 pt-2 text-xs text-ink-gray-6"
		>
			<p v-if="asset.result === 'Moved' && asset.new_location" class="flex items-center gap-1 font-medium text-ink-blue-3" data-fixed-asset-new-location>
				<Icon name="mapPin" :size="12" class="shrink-0" /><span class="truncate">Moved to {{ asset.new_location }}</span>
			</p>
			<p v-if="isInTransit" class="flex items-center gap-1 text-ink-amber-4">
				<Icon name="truck" :size="12" class="shrink-0" /><span class="truncate">In Transit on open DC</span>
			</p>
			<p v-if="asset.remark" class="truncate text-ink-gray-6" data-fixed-asset-remark-snippet>
				{{ asset.remark }}
			</p>
			<div class="flex items-center justify-between gap-2 text-[11px] text-ink-gray-5">
				<div class="flex flex-wrap items-center gap-2.5">
					<span v-if="proofCount > 0" class="inline-flex items-center gap-1 font-medium text-ink-gray-7 tabular-nums" data-fixed-asset-proof-count>
						<Icon name="camera" :size="12" />{{ proofCount }} {{ proofCount === 1 ? "photo" : "photos" }}
					</span>
					<span v-if="commentCount > 0" class="inline-flex items-center gap-1 font-medium text-ink-gray-7 tabular-nums" data-fixed-asset-comment-count>
						<Icon name="message" :size="12" />{{ commentCount }}
					</span>
					<span v-if="hasResult && asset.checked_by_name" class="truncate" data-fixed-asset-checked-by>
						{{ asset.checked_by_name }}
					</span>
				</div>
				<Icon name="chevronRight" :size="14" class="shrink-0 text-ink-gray-4 transition-transform group-hover:translate-x-0.5 group-hover:text-ink-gray-7" />
			</div>
		</footer>
		<div v-else class="flex items-center justify-end text-[11px] text-ink-gray-4">
			<span class="inline-flex items-center gap-0.5 group-hover:text-ink-gray-7">
				Tap to verify <Icon name="chevronRight" :size="13" />
			</span>
		</div>
	</article>
</template>
