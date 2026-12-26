<template>
	<div class="sales-launcher">
		<WorkspaceLoadError v-if="error" :message="error" :loading="loading" @retry="load" />
		<WorkspaceLauncher
			v-else
			title="Sales"
			:items="visibleItems"
			:reports="salesReportTabs(capabilities)"
			:loading="loading"
			:skeleton-count="4"
			empty-text="No permitted Sales workspaces"
		/>
	</div>
</template>

<script setup>
import { computed, onMounted, ref } from "vue"

import { getSalesCapabilities } from "../../api/sales.js"
import WorkspaceLauncher from "../../components/common/WorkspaceLauncher.vue"
import WorkspaceLoadError from "../../components/common/WorkspaceLoadError.vue"
import { salesReportTabs } from "../departmentReports.js"
import { SALES_WORKSPACES } from "../launcherCards.js"
import { loadPortalGuard } from "./portalGuardLoader.js"

const loading = ref(true)
const error = ref("")
const capabilities = ref({ sections: {} })
const permittedPortalCards = ref(new Set())

const partnerInstalled = () => Boolean(globalThis.window?.frappe?.boot?.partner_installed)

const visibleItems = computed(() =>
	SALES_WORKSPACES.filter((item) => {
		if (item.partner) return partnerInstalled() && permittedPortalCards.value.has(item.key)
		return Boolean(capabilities.value.sections?.[item.key]?.can_read)
	}),
)

async function loadPartnerCards() {
	if (!partnerInstalled()) return new Set()
	try {
		const { getPermittedPortalCardKeys } = await loadPortalGuard()
		return await getPermittedPortalCardKeys()
	} catch {
		return new Set()
	}
}

async function load() {
	loading.value = true
	error.value = ""
	try {
		const [salesCaps, portalKeys] = await Promise.all([
			getSalesCapabilities().then((value) => value || { sections: {} }),
			loadPartnerCards(),
		])
		capabilities.value = salesCaps
		permittedPortalCards.value = portalKeys
	} catch (reason) {
		error.value = reason?.message || "Unable to load the Sales workspace."
	} finally {
		loading.value = false
	}
}

onMounted(load)
</script>
