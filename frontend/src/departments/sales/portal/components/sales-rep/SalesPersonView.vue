<script setup>
import { computed, defineAsyncComponent } from "vue"
import { useRoute, useRouter } from "vue-router"
import RunReportView from "@/components/report/RunReportView.vue"

const SalesPersonDetail = defineAsyncComponent(() => import("./SalesPersonDetail.vue"))

/** Fusion's Sales Person tab: the list, or one person's detail (`?document=`) with a back bar. */
defineProps({ config: { type: Object, required: true } })
const route = useRoute()
const router = useRouter()
const person = computed(() => String(route.query.document ?? ""))

function openPerson(row) {
	router.push({ query: { ...route.query, document: row.sales_person } })
}
</script>

<template>
	<SalesPersonDetail v-if="person" :key="person" :config="config" :name="person" />
	<RunReportView v-else :config="config" @row-click="openPerson" />
</template>
