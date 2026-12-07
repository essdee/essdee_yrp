<template>
	<DepartmentPage title="Time and Action Update" :back-to="backTo" :back-label="backLabel" flat full-width inline-navigation>
		<TimeAndActionUpdatePanel :lot="route.query.lot || ''" :item="route.query.item || ''" :ta="route.query.ta || ''" @navigate="router.replace({ query: $event })" />
	</DepartmentPage>
</template>

<script setup>
import { useRoute, useRouter } from "vue-router"

import DepartmentPage from "../../../components/DepartmentPage.vue"
import TimeAndActionUpdatePanel from "./TimeAndActionUpdatePanel.vue"

/** Update page: the T&A update panel with its Lot, Item and selected T&A (`?ta=`) kept in the URL. */
defineProps({
	backTo: { type: String, default: "/planning" },
	backLabel: { type: String, default: "Planning" },
})
const route = useRoute()
const router = useRouter()
</script>
