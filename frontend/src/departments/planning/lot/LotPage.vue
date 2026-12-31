<template>
	<DepartmentPage
		title="Lot"
		back-to="/planning/lots"
		back-label="Lots"
		:show-title="false"
		flat
		full-width
		inline-navigation
	>
		<section class="purchase-lot-frame planning-lot-frame">
			<FabricDocumentWorkspace
				doctype="SD YRP Lot"
				title="Lot"
				:workspace="shellWorkspace"
				:loading="loading"
				:error="loadError"
				:acting="acting"
				:show-lifecycle-actions="false"
				:live-reload="refreshInBackground"
				@reload="load(true)"
			>
				<template #header="{ headingId }">
					<LotIdentity :name="workspace.name || lotId" :item="item" :delivery-date="deliveryDate" :status="workspace.status" :heading-id="headingId" />
				</template>
				<template #header-actions><DocumentActionStrip :actions="lotActions" doctype="SD YRP Lot" :docname="lotId" /></template>
				<template #print-actions="{ acting: busy }">
					<LotPlanShortcutButtons :lot="lotId" :access="workspace.plan_access" :disabled="Boolean(busy)" />
				</template>
				<template #matrix>
					<Tabs v-model:value="activeTab" scrollable class="lot-tabs erp-tabs">
						<TabList ref="tabList" class="lot-tablist">
							<Tab v-for="tab in timeAndAction.withTab(LOT_VIEW_TABS)" :key="tab.key" :value="tab.key">
								{{ tab.label }}
								<span v-if="lotTabCount(workspace, tab.key) !== null">{{ lotTabCount(workspace, tab.key) }}</span>
							</Tab>
						</TabList>
						<TabPanels ref="tabPanels" class="lot-panels">
							<TabPanel v-if="activeTab === 'lot'" value="lot">
								<LotViewMain v-model:expanded="expanded" :workspace="workspace" :scroll-to="scrollTo" include-empty />
							</TabPanel>
							<TabPanel v-else-if="activeTab === 'fabric'" value="fabric">
								<LotEmptyState
									v-if="!workspace.fabrics?.length"
									title="No cloth program yet"
									reason="No cloth routes are planned for this Lot."
								/>
								<LotFabricTab
									v-else
									:fabrics="workspace.fabrics || []"
								/>
							</TabPanel>
							<TabPanel v-else-if="activeTab === 'dia-conversions'" value="dia-conversions">
								<LotDiaConversionsTab :fabrics="workspace.fabrics || []" :other-conversions="workspace.other_conversions || []" />
							</TabPanel>
							<TabPanel v-else-if="activeTab === 'bom'" value="bom">
								<LotBomPanel :workspace="workspace">
									<template #actions><DocumentActionStrip :actions="bomActions" /></template>
								</LotBomPanel>
							</TabPanel>
							<TabPanel v-else-if="activeTab === 'time-and-action' && timeAndAction.canRead" value="time-and-action">
								<LotTimeAndActionTab v-bind="timeAndAction.tabProps" @create="timeAndAction.createVisible = true" @reverted="timeAndAction.changed">
									<template #actions="{ data }">
										<Button v-if="data.can_split" label="Split T&A" icon="pi pi-clone" severity="secondary" outlined size="small" @click="splitTimeAndActionVisible = true" />
									</template>
								</LotTimeAndActionTab>
							</TabPanel>
						</TabPanels>
					</Tabs>
				</template>
				<template #rail>
					<LotDocumentsRail
						ref="documentsRail"
						:documents="documents"
						:loading="documentsLoading"
						:error="documentsError"
						@retry="loadDocuments"
						@open="openDocument"
					/>
				</template>
			</FabricDocumentWorkspace>
		</section>
		<LotDocumentDialog
			v-model:visible="documentVisible"
			:lot="lotId"
			:doctype="selectedDocument.doctype"
			:name="selectedDocument.name"
			@hide="documentsRail?.restoreFocus()"
		/>
		<CreateTimeAndActionDialog v-model:visible="timeAndAction.createVisible" v-bind="timeAndAction.dialogProps" @created="timeAndAction.created" />
		<DocumentConfirmationDialog
			v-model:visible="unlinkVisible"
			title="Unlink PPO"
			:message="`Unlink the Production Order from ${lotId}? Item, Item Production Detail and the PPO quantities will be cleared.`"
			confirm-label="Unlink PPO"
			:busy="acting === 'unlink_ppo'"
			@confirm="unlinkPpo"
		/>
		<DocumentConfirmationDialog
			v-model:visible="bomConfirmVisible"
			title="Calculate BOM"
			:message="`Calculate BOM for ${lotId}?`"
			confirm-label="Calculate BOM"
			@confirm="calculateBom"
		/>
		<DocumentErrorDialog :message="bomError" retry-label="Reload" @dismiss="bomError = ''" @retry="load(true)" />
		<SplitTimeAndActionDialog v-if="timeAndAction.tabProps.timeAndAction" v-model:visible="splitTimeAndActionVisible" :time-and-action="timeAndAction.tabProps.timeAndAction" />
	</DepartmentPage>
</template>

<script setup>
import Button from "primevue/button"
import Tab from "primevue/tab"
import TabList from "primevue/tablist"
import TabPanel from "primevue/tabpanel"
import TabPanels from "primevue/tabpanels"
import Tabs from "primevue/tabs"
import { computed, nextTick, onBeforeUnmount, ref, watch } from "vue"
import { useRoute, useRouter } from "vue-router"

import { useToast } from "primevue/usetoast"
import { calculateLotBom, getLotDocuments, getLotWorkspace, unlinkLotProductionOrder } from "../../../api/planning.js"
import DepartmentPage from "../../../components/DepartmentPage.vue"
import DocumentActionStrip from "../../../components/documents/DocumentActionStrip.vue"
import DocumentConfirmationDialog from "../../../components/documents/DocumentConfirmationDialog.vue"
import DocumentErrorDialog from "../../../components/documents/DocumentErrorDialog.vue"
import { preserveListNavigationState } from "../../../router/listDocumentNavigation.js"
import FabricDocumentWorkspace from "../../fabric-store/FabricDocumentWorkspace.vue"
import LotBomPanel from "./LotBomPanel.vue"
import LotEmptyState from "./LotEmptyState.vue"
import LotFabricTab from "./LotFabricTab.vue"
import LotDiaConversionsTab from "./LotDiaConversionsTab.vue"
import LotIdentity from "./LotIdentity.vue"
import LotViewMain from "./LotViewMain.vue"
import { editTabFor } from "./lotEditor.js"
import { LOT_VIEW_TABS } from "./lotLayout.js"
import { calculateBomAction, lotTabCount, unlinkPpoAction } from "./lotViews.js"
import { useLotLayout } from "./useLotLayout.js"
import "./lot.css"
import { PLANNING_ROUTES, isCurrentRecordRequest } from "../planningViews.js"
import LotDocumentDialog from "./LotDocumentDialog.vue"
import LotDocumentsRail from "./LotDocumentsRail.vue"
import LotPlanShortcutButtons from "./LotPlanShortcutButtons.vue"
import CreateTimeAndActionDialog from "../time-and-action/CreateTimeAndActionDialog.vue"
import LotTimeAndActionTab from "../time-and-action/LotTimeAndActionTab.vue"
import SplitTimeAndActionDialog from "../time-and-action/SplitTimeAndActionDialog.vue"
import { useLotTimeAndActionTab } from "../time-and-action/useLotTimeAndActionTab.js"

const props = defineProps({ lotId: { type: String, required: true } })
const router = useRouter()
const toast = useToast()
const unlinkVisible = ref(false)
const bomConfirmVisible = ref(false)
const bomError = ref("")
const workspace = ref({})
const loading = ref(true)
const loadError = ref("")
const acting = ref("")
const documents = ref({})
const documentsLoading = ref(true)
const documentsError = ref("")
const documentsRail = ref(null)
const tabList = ref(null)
const tabPanels = ref(null)
const documentVisible = ref(false)
const selectedDocument = ref({ doctype: "", name: "" })
let loadSequence = 0
// Responses that land after leaving the page are dropped by the sequence checks.
onBeforeUnmount(() => { loadSequence += 1 })
let documentsSequence = 0
const shellWorkspace = computed(() =>
	loading.value || !workspace.value.name
		? {}
		: {
				...workspace.value,
				record: {
					doctype: "SD YRP Lot",
					name: workspace.value.name,
					status: workspace.value.status,
					modified: workspace.value.modified,
				},
			},
)
const headerValues = computed(
	() => new Map((workspace.value.header || []).map((field) => [field.fieldname, field.value])),
)
const item = computed(() => headerValues.value.get("item"))
const deliveryDate = computed(() => headerValues.value.get("expected_delivery_date"))
const { activeTab, expanded, scrollTo } = useLotLayout(LOT_VIEW_TABS, useRoute(), router)
if (!expanded.value.includes("process-flow")) expanded.value = [...expanded.value, "process-flow"]

const timeAndAction = useLotTimeAndActionTab({ lotId: () => props.lotId, department: "planning", activeTab, onChanged: () => load(true) })
const splitTimeAndActionVisible = ref(false)
const lotActions = computed(() => [
	...timeAndAction.actions(acting.value),
	...(workspace.value.permissions?.can_write ? [{
		key: "edit", label: "Edit", icon: "pi pi-pencil", primary: true,
		command: openEditor, disabled: Boolean(acting.value),
	}] : []),
	...calculateBomAction(workspace.value, () => { bomConfirmVisible.value = true }, acting.value),
	...unlinkPpoAction(workspace.value, () => { unlinkVisible.value = true }, acting.value),
])
const bomActions = computed(() => lotActions.value.filter((action) => action.key === "calculate_bom"))
function openEditor() {
 return router.push({ name: PLANNING_ROUTES.lotEdit, params: { lotId: props.lotId },
  query: { tab: editTabFor(activeTab.value) },
  state: preserveListNavigationState(props.lotId, workspace.value.modified) })
}

async function unlinkPpo() {
	if (acting.value) return
	acting.value = "unlink_ppo"
	try {
		await unlinkLotProductionOrder(props.lotId, workspace.value.modified)
		unlinkVisible.value = false
		toast.add({ severity: "success", summary: "PPO unlinked", detail: props.lotId, life: 3500 })
		await load(true)
	} catch (error) {
		toast.add({ severity: "error", summary: "Could not unlink PPO", detail: error.message, life: 6000 })
	} finally {
		if (acting.value === "unlink_ppo") acting.value = ""
	}
}

async function calculateBom() {
	if (acting.value) return
	const lot = props.lotId
	bomConfirmVisible.value = false
	bomError.value = ""
	acting.value = "calculate_bom"
	try {
		await calculateLotBom(lot, workspace.value.modified)
		if (lot !== props.lotId) return
		await refreshInBackground()
		toast.add({ severity: "success", summary: "BOM calculated", detail: lot, life: 3500 })
	} catch (error) {
		if (lot === props.lotId) bomError.value = error.message
	} finally {
		if (lot === props.lotId && acting.value === "calculate_bom") acting.value = ""
	}
}

async function load(refresh = false) {
	const sequence = ++loadSequence
	const requestedName = props.lotId
	loading.value = true
	acting.value = refresh ? "reload" : ""
	loadError.value = ""
	workspace.value = {}
	loadDocuments()
	try {
		const payload = await getLotWorkspace(requestedName)
		if (isCurrentRecordRequest(requestedName, props.lotId, sequence, loadSequence))
			workspace.value = payload
	} catch (reason) {
		if (sequence === loadSequence)
			loadError.value = reason?.message || "Unable to load this Lot."
	} finally {
		if (sequence === loadSequence) {
			loading.value = false
			acting.value = ""
		}
	}
}

/** Live update: refetches the Lot in place, keeping the page, tab and scroll. */
async function refreshInBackground() {
	const sequence = ++loadSequence
	const requestedName = props.lotId
	const payload = await getLotWorkspace(requestedName)
	if (isCurrentRecordRequest(requestedName, props.lotId, sequence, loadSequence)) workspace.value = payload
}

async function loadDocuments() {
	const sequence = ++documentsSequence
	const requestedName = props.lotId
	documentsLoading.value = true
	documentsError.value = ""
	documents.value = {}
	try {
		const payload = await getLotDocuments(requestedName)
		if (isCurrentRecordRequest(requestedName, props.lotId, sequence, documentsSequence))
			documents.value = payload
	} catch (reason) {
		if (sequence === documentsSequence)
			documentsError.value = reason?.message || "Unable to load linked Purchase documents."
	} finally {
		if (sequence === documentsSequence) documentsLoading.value = false
	}
}

function openDocument(document) {
	selectedDocument.value = document
	documentVisible.value = true
}
watch(activeTab, async () => {
	await nextTick()
	if (tabPanels.value?.$el) tabPanels.value.$el.scrollTop = 0
	const tabListElement = tabList.value?.$el
	if (
		window.matchMedia("(max-width: 900px)").matches &&
		tabListElement?.getBoundingClientRect().top < 0
	) {
		tabListElement.scrollIntoView({ block: "nearest" })
	}
})
watch(
	() => props.lotId,
	() => {
		documentVisible.value = false
		bomConfirmVisible.value = false
		bomError.value = ""
		load()
	},
	{ immediate: true },
)
</script>
