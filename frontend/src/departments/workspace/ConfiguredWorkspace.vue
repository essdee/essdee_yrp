<template>
	<DepartmentPage :title="title" :show-title="false" flat inline-navigation>
		<WorkspaceLoadError v-if="loadError" :message="loadError" :loading="loading" @retry="load({ force: true })" />
		<WorkspaceLauncher
			v-else
			:title="title"
			:eyebrow="eyebrow"
			:sections="sections"
			:reports="reports"
			:reports-card-key="departmentKey && `${departmentKey}:reports`"
			:report-query-key="reportQueryKey"
			:loading="loading"
			empty-text="No permitted workspaces in this layout"
			:skeleton-count="cardCount"
		/>
	</DepartmentPage>
</template>

<script setup>
import { onMounted, ref } from "vue"

import { getDepartmentCapabilities } from "../../api/departmentSearch.js"
import { getSalesCapabilities } from "../../api/sales.js"
import DepartmentPage from "../../components/DepartmentPage.vue"
import WorkspaceLauncher from "../../components/common/WorkspaceLauncher.vue"
import WorkspaceLoadError from "../../components/common/WorkspaceLoadError.vue"
import { getVisibleSalesCards } from "../sales/salesCards.js"
import {
	getReadableSections,
	getRequiredCapabilityKeys,
	getSalesReportTabs,
	getWorkspaceView,
	hasNativeSalesSectionCards,
	hasPartnerSectionCards,
	hasSalesReportsCard,
	isLightSalesSections,
	loadCachedWorkspaceCapabilities,
	loadDepartmentCardSources,
} from "./workspaceSections.js"

/** `departmentKey` is set for an overridden department landing; without it this is the user's /workspace home. */
const props = defineProps({ departmentKey: { type: String, default: "" } })
const view = getWorkspaceView(props.departmentKey)
const title = view.title
const eyebrow = props.departmentKey ? "Department workspace" : "Your workspace"
const cardCount = Math.max(1, view.sections.reduce((count, section) => count + section.cards.length, 0))
const loading = ref(true)
const loadError = ref("")
const sections = ref([])
const reports = ref([])
const reportQueryKey = ref("report")

async function load({ force = false } = {}) {
	loading.value = true
	loadError.value = ""
	try {
		// When the customised layout includes partner cards, start partner boot/policy in parallel with capabilities.
		const partnerWarmup = hasPartnerSectionCards(view.sections) ? getVisibleSalesCards({}, { includePartner: true }).catch(() => []) : null
		const lightSales = (!props.departmentKey || props.departmentKey === "sales") && isLightSalesSections(view.sections)
		if (lightSales) {
			const needsNative = hasNativeSalesSectionCards(view.sections)
			const [all] = await Promise.all([
				needsNative
					? loadCachedWorkspaceCapabilities("sales", () => getSalesCapabilities().then((sales) => ({ sales: sales || {} })), { force })
					: Promise.resolve({}),
				partnerWarmup,
			])
			sections.value = await getReadableSections(view.sections, all)
			reports.value = props.departmentKey === "sales" && hasSalesReportsCard(view.sections) ? await getSalesReportTabs(all.sales) : []
			reportQueryKey.value = "report"
			return
		}
		const capabilityKeys = getRequiredCapabilityKeys(view.sections, props.departmentKey)
		const cacheKey = `dept:${capabilityKeys ? [...capabilityKeys].sort().join(",") : "*"}`
		const [all, DEPARTMENT_CARD_SOURCES] = await Promise.all([
			capabilityKeys && !capabilityKeys.length
				? Promise.resolve({})
				: loadCachedWorkspaceCapabilities(cacheKey, () => getDepartmentCapabilities(capabilityKeys).then((value) => value || {}), { force }),
			loadDepartmentCardSources(),
			partnerWarmup,
		])
		const source = props.departmentKey ? await DEPARTMENT_CARD_SOURCES[props.departmentKey]?.(all, { includePartner: false }) : null
		sections.value = await getReadableSections(view.sections, all)
		reports.value = source?.reports || []
		reportQueryKey.value = source?.reportQueryKey || "report"
	} catch (reason) {
		sections.value = []
		loadError.value = reason?.message || "Unable to load your workspace."
	} finally {
		loading.value = false
	}
}

onMounted(load)
</script>
