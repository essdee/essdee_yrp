<template>
	<section
		v-if="!reportCards"
		class="workspace-launcher erp-workspace erp-workspace-entry"
		:class="{ 'workspace-launcher--compact': compact }"
		:aria-labelledby="headingId"
		:aria-busy="loading"
	>
		<header class="erp-page-header workspace-launcher__header">
			<InlinePageNavigation :show-back="false" />
			<div class="workspace-launcher__title">
				<p v-if="eyebrow" class="erp-page-header__eyebrow">{{ eyebrow }}</p>
				<h1 :id="headingId">{{ title }}</h1>
			</div>
			<div v-if="!loading && searchCards.length" class="workspace-launcher__search">
				<WorkspaceSearch
					:cards="searchCards"
					:reports="searchReports"
					:reports-to="reportsCard?.to"
					:report-query-key="reportQueryKey"
					@select-card="selectedCardKey = $event"
				/>
			</div>
			<div v-if="$slots.context" class="workspace-launcher__context"><slot name="context" /></div>
		</header>

		<div v-if="loading" class="workspace-launcher__grid" aria-label="Loading workspaces">
			<span class="workspace-launcher__loading-status" role="status">Loading workspaces</span>
			<div v-for="index in skeletonCount" :key="index" class="workspace-launcher__skeleton">
				<Skeleton height="124px" border-radius="14px" />
			</div>
		</div>
		<template v-else-if="shownSections.length">
			<section v-for="(section, index) in shownSections" :key="index" class="workspace-launcher__section" :aria-label="section.label || undefined">
				<h2 v-if="section.label" class="workspace-launcher__section-title">{{ section.label }}</h2>
				<div class="workspace-launcher__grid">
					<template v-for="item in section.items" :key="item.key">
						<a
							v-if="item.external && item.href"
							class="workspace-launcher__card erp-card"
							:href="item.href"
							target="_blank"
							rel="noopener"
						>
							<span class="workspace-launcher__icon"><i :class="item.icon" aria-hidden="true" /></span>
							<span class="workspace-launcher__body">
								<strong>{{ item.label }}</strong>
								<small>{{ item.description }}</small>
								<span v-if="item.badge" class="workspace-launcher__badge">{{ item.badge }}</span>
							</span>
							<i class="pi pi-external-link workspace-launcher__arrow" aria-hidden="true" />
						</a>
						<RouterLink
							v-else
							class="workspace-launcher__card erp-card"
							:to="item.to"
						>
							<span class="workspace-launcher__icon"><i :class="item.icon" aria-hidden="true" /></span>
							<span class="workspace-launcher__body">
								<strong>{{ item.label }}</strong>
								<small>{{ item.description }}</small>
								<span v-if="item.badge" class="workspace-launcher__badge">{{ item.badge }}</span>
							</span>
							<i class="pi pi-arrow-right workspace-launcher__arrow" aria-hidden="true" />
						</RouterLink>
					</template>
				</div>
			</section>
		</template>
		<div v-else class="workspace-launcher__empty erp-card">
			<i class="pi pi-lock" aria-hidden="true" />
			<strong>{{ emptyText }}</strong>
		</div>
	</section>
</template>

<script setup>
import Skeleton from "primevue/skeleton"
import { computed, inject, ref, watchEffect } from "vue"
import { RouterLink } from "vue-router"
import { isWorkspaceInLayout } from "../../router/departmentLock.js"
import { canOpenList } from "../../router/listPermission.js"
import InlinePageNavigation from "../navigation/InlinePageNavigation.vue"
import { workspaceCardsSinkKey } from "../navigation/moduleSidebar.js"
import { visibleWorkspaceCards } from "./workspaceSearch.js"
import WorkspaceSearch from "./WorkspaceSearch.vue"

const props = defineProps({
	title: { type: String, required: true },
	items: { type: Array, default: () => [] },
	loading: { type: Boolean, default: false },
	emptyText: { type: String, default: "No permitted workspaces" },
	skeletonCount: { type: Number, default: 4 },
	compact: { type: Boolean, default: false },
	eyebrow: { type: String, default: "Department workspace" },
	reports: { type: Array, default: () => [] },
	reportQueryKey: { type: String, default: "report" },
	/** Titled card groups `[{ label, items }]` drawn instead of `items`. */
	sections: { type: Array, default: () => [] },
	/** Key of the section card that opens `reports`, e.g. `merch:reports`. */
	reportsCardKey: { type: String, default: "" },
})
const selectedCardKey = ref("")
const reportCards = inject(workspaceCardsSinkKey, null)

const isVisible = (item) => isWorkspaceInLayout(item) && (item.external || canOpenList(item.to))
const visibleItems = computed(() => props.items.filter(isVisible))
const visibleSections = computed(() => props.sections.map((section) => ({ label: section.label, items: section.items.filter(isVisible) })).filter((section) => section.items.length))
const searchCards = computed(() => props.sections.length ? visibleSections.value.flatMap((section) => section.items.map((item) => ({ ...item, group: section.label }))) : visibleItems.value)
const shownSections = computed(() => {
	if (!props.sections.length) return visibleItems.value.length ? [{ label: "", items: visibleWorkspaceCards(visibleItems.value, selectedCardKey.value) }] : []
	const picked = visibleSections.value.map((section) => ({ ...section, items: section.items.filter((item) => item.key === selectedCardKey.value) })).filter((section) => section.items.length)
	return picked.length ? picked : visibleSections.value
})
const reportsCard = computed(() => searchCards.value.find((item) => item.key === "reports" || item.key === props.reportsCardKey))
const searchReports = computed(() => reportsCard.value ? props.reports : [])
if (reportCards) watchEffect(() => reportCards(props.loading ? [] : searchCards.value))
const headingId = computed(() => `${props.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-workspace-title`)
</script>

<style scoped>
.workspace-launcher.erp-workspace.erp-workspace-entry {
	box-sizing: border-box;
	width: 100%;
	max-width: calc(var(--erp-workspace-max-width) + 2 * var(--erp-page-gutter));
	margin-inline: auto;
	padding: 22px var(--erp-page-gutter) 60px;
}

.workspace-launcher__title {
	min-width: 0;
}

.workspace-launcher__search {
	width: min(360px, 36%);
	margin-left: auto;
}

.workspace-launcher__context {
	width: min(380px, 40%);
	margin-left: auto;
}

.workspace-launcher__search + .workspace-launcher__context {
	margin-left: var(--erp-space-3);
}

.workspace-launcher__header:has(.workspace-launcher__context) .workspace-launcher__search {
	align-self: flex-end;
}

.workspace-launcher__grid {
	position: relative;
	display: grid;
	grid-template-columns: repeat(3, minmax(0, 1fr));
	gap: var(--erp-density-gap);
}

.workspace-launcher__section + .workspace-launcher__section {
	margin-top: var(--erp-space-5);
}

.workspace-launcher__section-title {
	margin: 0 0 var(--erp-space-3);
	color: var(--erp-text);
	font-size: var(--erp-font-size-section);
	font-weight: var(--erp-font-weight-semibold);
}

.workspace-launcher__skeleton {
	overflow: hidden;
	border-radius: var(--erp-panel-radius);
	background: var(--erp-surface-muted);
}

.workspace-launcher__loading-status {
	position: absolute;
	width: 1px;
	height: 1px;
	padding: 0;
	overflow: hidden;
	clip: rect(0, 0, 0, 0);
	white-space: nowrap;
	border: 0;
}

.workspace-launcher__card {
	display: grid;
	grid-template-columns: auto minmax(0, 1fr) auto;
	min-width: 0;
	min-height: 110px;
	padding: 16px 18px;
	align-items: center;
	transition: box-shadow var(--erp-transition-card), transform var(--erp-transition-card);
}

.workspace-launcher__card:focus-visible {
	outline: 2px solid var(--erp-accent);
	outline-offset: 2px;
}

.workspace-launcher__icon {
	display: grid;
	width: 36px;
	height: 36px;
	margin-right: var(--erp-space-3);
	color: var(--erp-accent-ink);
	font-size: var(--erp-font-size-section);
	background: var(--erp-accent-soft);
	border-radius: 8px;
	place-items: center;
}

.workspace-launcher__body {
	display: flex;
	min-width: 0;
	flex-direction: column;
	justify-content: center;
	overflow-wrap: anywhere;
}

.workspace-launcher__badge {
	align-self: flex-start;
	margin-top: var(--erp-space-1);
	padding: 1px 8px;
	border-radius: var(--erp-pill-radius);
	background: var(--erp-attention-soft);
	color: var(--erp-attention);
	font-size: var(--erp-font-size-caption);
	font-weight: var(--erp-font-weight-semibold);
}

.workspace-launcher__body strong {
	color: var(--erp-text);
	font-size: var(--erp-font-size-body);
	font-weight: var(--erp-font-weight-semibold);
}

.workspace-launcher__body small {
	display: -webkit-box;
	overflow: hidden;
	-webkit-box-orient: vertical;
	-webkit-line-clamp: 2;
	margin-top: var(--erp-space-1);
	color: var(--erp-text-muted);
	font-size: var(--erp-font-size-caption);
	line-height: var(--erp-line-height-body);
}

.workspace-launcher__arrow {
	margin-left: var(--erp-space-2);
	color: var(--erp-text-subtle);
	font-size: var(--erp-font-size-body);
	transition: color var(--erp-transition-fast), transform var(--erp-transition-fast);
}

@media (hover: hover) and (prefers-reduced-motion: no-preference) {
	.workspace-launcher__card:hover {
		box-shadow: var(--erp-shadow-pop);
		transform: translateY(-1px);
	}
	.workspace-launcher__card:hover .workspace-launcher__arrow {
		color: var(--erp-accent);
		transform: translateX(2px);
	}
}

.workspace-launcher__empty {
	display: grid;
	min-height: 140px;
	color: var(--erp-text-muted);
	place-items: center;
	align-content: center;
	gap: var(--erp-space-2);
}

.workspace-launcher__empty i {
	color: var(--erp-accent-ink);
	font-size: var(--erp-font-size-hero);
}

.workspace-launcher__empty strong {
	color: var(--erp-text);
	font-size: var(--erp-font-size-body);
}

@media (max-width: 760px) {
	.workspace-launcher--compact .workspace-launcher__header {
		flex-wrap: wrap;
	}
	.workspace-launcher--compact .workspace-launcher__context,
	.workspace-launcher--compact .workspace-launcher__search {
		width: 100%;
		margin-left: 0;
		padding-left: 46px;
	}
}

@media (max-width: 1024px) {
	.workspace-launcher__grid {
		grid-template-columns: repeat(2, minmax(0, 1fr));
	}
}

@media (max-width: 820px) {
	.workspace-launcher__card {
		padding: var(--erp-space-3);
	}
}

@media (max-width: 640px) {
	.workspace-launcher.erp-workspace.erp-workspace-entry {
		padding-top: var(--erp-space-4);
	}
	.workspace-launcher__header {
		flex-wrap: wrap;
		row-gap: var(--erp-space-3);
	}
	.workspace-launcher__title {
		flex: 1 1 auto;
	}
	.workspace-launcher__search,
	.workspace-launcher__context,
	.workspace-launcher__search + .workspace-launcher__context {
		width: 100%;
		margin-left: 0;
	}
	.workspace-launcher--compact .workspace-launcher__context,
	.workspace-launcher--compact .workspace-launcher__search {
		padding-left: 0;
	}
	.workspace-launcher__grid {
		grid-template-columns: 1fr;
	}
	.workspace-launcher__card {
		min-height: 0;
		padding: 12px 14px;
	}
	.workspace-launcher__icon {
		width: 32px;
		height: 32px;
	}
}
</style>
