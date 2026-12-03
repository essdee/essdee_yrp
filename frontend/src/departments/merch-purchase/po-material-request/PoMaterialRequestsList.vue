<template>
	<DepartmentPage title="PO Material Requests" :back-to="poMaterialRequestRoutes.departmentPath" :back-label="poMaterialRequestRoutes.department" :show-title="false" flat full-width inline-navigation>
		<WorkspaceLoadError v-if="error" :message="error" :loading="loading" @retry="load" />
		<Message v-else-if="!loading && !capabilities.can_read" severity="warn" :closable="false">You do not have permission to view PO Material Requests.</Message>
		<ListView v-else doctype="SD YRP PO Material Request" title="PO Material Requests" :eyebrow="poMaterialRequestRoutes.department" name-column-label="PO Material Request" search-placeholder="Search PO Material Requests…" :default-columns="PO_MATERIAL_REQUEST_COLUMNS" :allow-bulk-actions="false" clickable viewport-bounded @row-click="openRecord">
			<template #toolbar-actions><Button v-if="capabilities.can_create" label="New" icon="pi pi-plus" @click="router.push({ name: poMaterialRequestRoutes.new })" /></template>
		</ListView>
	</DepartmentPage>
</template>

<script setup>
import Button from "primevue/button"
import Message from "primevue/message"
import { onMounted, ref } from "vue"
import { useRouter } from "vue-router"
import { getPoMaterialRequestListCapabilities } from "../../../api/poMaterialRequest.js"
import DepartmentPage from "../../../components/DepartmentPage.vue"
import ListView from "../../../components/common/ListView.vue"
import WorkspaceLoadError from "../../../components/common/WorkspaceLoadError.vue"
import { openListDocument } from "../../../router/listDocumentNavigation.js"
import { MERCH_PURCHASE_PO_MATERIAL_REQUEST_ROUTES, PO_MATERIAL_REQUEST_COLUMNS } from "./poMaterialRequestViews.js"

const props = defineProps({ poMaterialRequestRoutes: { type: Object, default: () => MERCH_PURCHASE_PO_MATERIAL_REQUEST_ROUTES } })
const poMaterialRequestRoutes = props.poMaterialRequestRoutes
const router = useRouter()
const capabilities = ref({})
const error = ref("")
const loading = ref(true)
async function load() {
	loading.value = true
	error.value = ""
	try { capabilities.value = await getPoMaterialRequestListCapabilities() }
	catch (reason) { error.value = reason.message }
	finally { loading.value = false }
}
function openRecord(row, snapshot) {
	return openListDocument(router, row, snapshot, { routeName: poMaterialRequestRoutes.view, paramName: "requestId" })
}
onMounted(load)
</script>
