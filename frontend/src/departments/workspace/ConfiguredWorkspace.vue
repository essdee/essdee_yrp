<template>
	<DepartmentPage :title="title" :show-title="false" flat inline-navigation>
		<WorkspaceLoadError v-if="loadError" :message="loadError" :loading="loading" @retry="load" />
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
import DepartmentPage from "../../components/DepartmentPage.vue"
import WorkspaceLauncher from "../../components/common/WorkspaceLauncher.vue"
import WorkspaceLoadError from "../../components/common/WorkspaceLoadError.vue"
import { DEPARTMENT_CARD_SOURCES } from "../search/departmentCards.js"
import { hasPartnerSectionCards, getReadableSections, getWorkspaceView } from "./workspaceSections.js"
import { getVisibleSalesCards } from "../sales/salesCards.js"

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

async function load() {
	loading.value = true
	loadError.value = ""
	try {
		// When the customised layout includes partner cards, start partner boot/policy in parallel with department capabilities.
		const partnerWarmup = hasPartnerSectionCards(view.sections) ? getVisibleSalesCards({}, { includePartner: true }).catch(() => []) : null
		const [all] = await Promise.all([getDepartmentCapabilities().then((value) => value || {}), partnerWarmup])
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
