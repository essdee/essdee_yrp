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
import { onMounted, ref } from "vue"

import { getSalesCapabilities } from "../../api/sales.js"
import WorkspaceLauncher from "../../components/common/WorkspaceLauncher.vue"
import WorkspaceLoadError from "../../components/common/WorkspaceLoadError.vue"
import { salesReportTabs } from "../departmentReports.js"
import { getVisibleSalesCards } from "./salesCards.js"

const loading = ref(true)
const error = ref("")
const capabilities = ref({ sections: {} })
const visibleItems = ref([])

async function load() {
	loading.value = true
	error.value = ""
	try {
		const loaded = getSalesCapabilities().then((value) => value || { sections: {} })
		visibleItems.value = await getVisibleSalesCards(loaded.then((value) => value.sections))
		capabilities.value = await loaded
	} catch (reason) {
		error.value = reason?.message || "Unable to load the Sales workspace."
	} finally {
		loading.value = false
	}
}

onMounted(load)
</script>
