<script setup>
import { computed, onMounted, reactive, ref } from "vue"
import { useRoute, useRouter } from "vue-router"
import { getCartonEditor, saveCartonSlip } from "@/api/cartons"
import CartonItemsTable from "@/components/packing-slips/CartonItemsTable.vue"
import { applyAssignment, buildRequest, cartonTotal, clampMoveQuantity, getSaveError, itemKeys, itemTotal, loadCartons, returnItem } from "@/components/packing-slips/cartons"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { useToastStore } from "@/stores/toast"

/** Fusion CartonSlipEditorView: split a packing slip's boxes into its cartons by drag or Assign. */
const route = useRoute()
const router = useRouter()
const toast = useToastStore()

const name = computed(() => String(route.params.name ?? ""))
const loading = ref(true)
const saving = ref(false)
const error = ref("")
const sizeTypes = ref({})
const state = reactive({ remaining: [], cartons: [] })
const dragState = ref(null)
const pendingMove = ref(null)
const isAssignOpen = ref(false)
const isPreviewOpen = ref(false)
const isDiscardOpen = ref(false)

const total = (item) => itemTotal(item, sizeTypes.value)
const keys = (item) => itemKeys(item, sizeTypes.value)
const cartonBoxes = (carton) => cartonTotal(carton, sizeTypes.value)
const cartonOptions = computed(() => state.cartons.map((carton) => ({ label: `Carton ${carton.number}`, value: String(carton.number) })))
const remainingItems = computed(() => state.remaining.filter((item) => total(item) > 0))
const remainingBoxes = computed(() => remainingItems.value.reduce((sum, item) => sum + total(item), 0))
const assignedBoxes = computed(() => state.cartons.reduce((sum, carton) => sum + cartonBoxes(carton), 0))
const moveTotal = computed(() => Object.values(pendingMove.value?.quantities ?? {}).reduce((sum, value) => sum + Number(value || 0), 0))

function goBack() {
	router.push({ name: "packing-slips" })
}

async function load() {
	loading.value = true
	error.value = ""
	try {
		const data = await getCartonEditor(name.value)
		sizeTypes.value = data.size_types ?? {}
		Object.assign(state, loadCartons(data))
	} catch (requestError) {
		error.value = requestError?.message || "Unable to load carton slip"
	} finally {
		loading.value = false
	}
}

function openAssignment(item, targetCarton = state.cartons[0]?.number, source = null) {
	if (!item || !targetCarton) return
	pendingMove.value = {
		item,
		targetCarton: String(targetCarton),
		source,
		quantities: Object.fromEntries(keys(item).map((key) => [key, 0])),
	}
	isAssignOpen.value = true
}

function confirmAssignment() {
	const problem = applyAssignment(state, pendingMove.value, sizeTypes.value)
	if (problem) return toast.warn(...problem)
	isAssignOpen.value = false
	pendingMove.value = null
}

function beginRemainingDrag(item, event) {
	if (total(item) <= 0) return event.preventDefault()
	dragState.value = { source: "remaining", item }
	event.dataTransfer.effectAllowed = "move"
	event.dataTransfer.setData("text/plain", `remaining:${item.key}`)
}

function beginCartonDrag(cartonIndex, itemIndex, event) {
	dragState.value = { source: "carton", cartonIndex, itemIndex }
	event.dataTransfer.effectAllowed = "move"
	event.dataTransfer.setData("text/plain", `carton:${cartonIndex}:${itemIndex}`)
}

function finishDrag() {
	dragState.value = null
}

function dropOnCarton(targetIndex) {
	const drag = dragState.value
	const target = state.cartons[targetIndex]?.number
	if (drag?.source === "remaining") openAssignment(drag.item, target, { type: "remaining" })
	else if (drag?.source === "carton" && drag.cartonIndex !== targetIndex) {
		openAssignment(state.cartons[drag.cartonIndex]?.items?.[drag.itemIndex], target, { type: "carton", ...drag })
	}
	finishDrag()
}

function dropOnRemaining() {
	const drag = dragState.value
	if (drag?.source === "carton") returnItem(state, drag.cartonIndex, drag.itemIndex, sizeTypes.value)
	finishDrag()
}

function requestSave() {
	const problem = getSaveError(state, sizeTypes.value)
	if (problem) return toast.warn(...problem)
	isPreviewOpen.value = true
}

async function save() {
	isPreviewOpen.value = false
	const problem = getSaveError(state, sizeTypes.value)
	if (problem) return toast.warn(...problem)
	saving.value = true
	try {
		await saveCartonSlip(name.value, buildRequest(state.cartons))
		toast.success("Carton Slip Saved", `${name.value} carton split was updated`)
		await router.push({ name: "packing-slips" })
	} catch (requestError) {
		toast.error("Save Failed", requestError?.message || "Unable to save carton slip")
	} finally {
		saving.value = false
	}
}

function discardChanges() {
	isDiscardOpen.value = false
	goBack()
}

onMounted(load)

const workspace = "flex min-h-0 min-w-0 flex-col overflow-hidden rounded-xl border border-outline-gray-2 bg-surface-cards transition-colors"
const workspaceHeader = "flex flex-none items-center justify-between gap-3 border-b border-outline-gray-2 bg-surface-cards px-3 py-2.5 max-md:flex-col max-md:items-start"
const count = "flex-none rounded-full bg-accent-soft px-2 py-1 text-xs font-semibold whitespace-nowrap text-accent max-md:whitespace-normal"
const empty = "flex min-h-32 flex-auto items-center justify-center rounded-lg border border-dashed border-outline-gray-3 bg-surface-gray-1 text-center text-sm text-ink-gray-5"
const highlight = "border-accent/60 bg-accent-soft"
const tableCell = "border border-outline-gray-2 px-1 py-2 text-center"
</script>

<template>
	<section class="flex min-h-full min-w-0 flex-col bg-surface-cards" data-carton-editor>
		<header class="sticky top-0 z-20 flex flex-wrap items-center gap-3 border-b border-outline-gray-1 bg-surface-cards px-4 py-3 max-md:items-start max-md:px-3 max-md:py-2.5">
			<Button variant="outline" title="Back" aria-label="Back" @click="goBack">
				<Icon name="arrowLeft" :size="15" />
			</Button>
			<div class="min-w-48 flex-auto max-md:min-w-0 max-md:basis-[calc(100%-3.5rem)]">
				<h1 class="text-base font-semibold text-ink-gray-9">Carton Process {{ name }}</h1>
				<p class="text-xs text-ink-gray-5">Assign the packing-slip quantities into cartons</p>
			</div>
			<div class="flex flex-wrap gap-2 max-md:w-full max-md:[&>*]:flex-1">
				<Button variant="outline" class="border-outline-red-2 text-ink-red-4" :disabled="loading || saving" @click="isDiscardOpen = true">
					Clear Carton Slip
				</Button>
				<Button variant="solid" :loading="saving" :disabled="loading || Boolean(error)" @click="requestSave">
					<Icon name="save" :size="14" />Save Carton Slip
				</Button>
			</div>
		</header>

		<div v-if="loading" class="grid flex-1 place-items-center py-16" role="status">
			<div class="grid justify-items-center gap-3 text-sm text-ink-gray-6">
				<Spinner :size="24" class="text-accent" />Loading carton slip…
			</div>
		</div>
		<div v-else-if="error" class="m-4 rounded-lg border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">{{ error }}</div>

		<main
			v-else
			class="grid min-h-0 flex-auto grid-rows-[minmax(13rem,auto)_minmax(20rem,1fr)] gap-3 bg-surface-gray-1 p-3 pb-[calc(5rem+env(safe-area-inset-bottom))] max-md:flex max-md:flex-col max-md:p-2 md:pb-3"
			data-carton-editor-scroll
		>
			<section :class="[workspace, dragState?.source === 'carton' && highlight]" data-carton-unassigned-section @dragover.prevent @drop.prevent="dropOnRemaining">
				<div :class="workspaceHeader">
					<div class="min-w-0">
						<h2 class="text-[15px] font-semibold text-ink-gray-9">Available Packing Slip Items</h2>
						<p class="text-xs text-ink-gray-5">Drag an item to a carton or use Assign to split its quantities.</p>
					</div>
					<span v-if="remainingItems.length" :class="count">{{ remainingItems.length }} items · {{ remainingBoxes }} boxes</span>
				</div>
				<div class="min-h-0 overflow-auto p-3 max-md:max-h-[26rem] max-md:p-2">
					<CartonItemsTable
						v-if="remainingItems.length"
						:items="remainingItems"
						:size-types="sizeTypes"
						actionable
						@assign="openAssignment"
						@drag-start="beginRemainingDrag"
						@drag-end="finishDrag"
					/>
					<div v-else :class="empty" data-carton-unassigned-empty>All quantities have been assigned to cartons.</div>
				</div>
			</section>

			<section :class="workspace" data-carton-assigned-section>
				<div :class="workspaceHeader">
					<div class="min-w-0">
						<h2 class="text-[15px] font-semibold text-ink-gray-9">Cartons</h2>
						<p class="text-xs text-ink-gray-5">Drop items into a carton; drag between cartons to redistribute.</p>
					</div>
					<span :class="count">{{ state.cartons.length }} cartons · {{ assignedBoxes }} boxes</span>
				</div>
				<div class="grid min-h-0 grid-cols-[repeat(auto-fit,minmax(min(17rem,100%),1fr))] content-start gap-3 overflow-auto p-3 max-md:grid-cols-1 max-md:overflow-visible max-md:p-2">
					<article
						v-for="(carton, cartonIndex) in state.cartons"
						:key="carton.number"
						class="flex h-[clamp(16rem,32vh,21rem)] w-full min-w-0 flex-col overflow-hidden rounded-[0.625rem] border border-outline-gray-2 bg-surface-gray-1 shadow-sm transition-colors max-md:h-[min(20rem,62vh)]"
						:class="dragState && !(dragState.source === 'carton' && dragState.cartonIndex === cartonIndex) && highlight"
						data-carton-card
						@dragover.prevent
						@drop.prevent="dropOnCarton(cartonIndex)"
					>
						<div class="flex items-center gap-2 border-b border-outline-gray-1 bg-surface-cards px-3 py-2">
							<h3 class="mr-auto text-sm font-semibold text-ink-gray-9">Carton No: {{ carton.number }}</h3>
							<Icon name="info" :size="14" class="text-ink-gray-5" />
						</div>
						<div v-if="!carton.items.length" :class="empty" class="m-2">Drop items here</div>
						<div v-else class="flex-1 space-y-2 overflow-y-auto p-2">
							<div
								v-for="(item, itemIndex) in carton.items"
								:key="`${item.key}-${itemIndex}`"
								draggable="true"
								class="flex cursor-grab items-center gap-2 rounded-md border border-outline-gray-2 bg-surface-cards px-2 py-2 shadow-sm active:cursor-grabbing"
								data-carton-item
								@dragstart="beginCartonDrag(cartonIndex, itemIndex, $event)"
								@dragend="finishDrag"
							>
								<div class="min-w-0 flex-1">
									<div class="truncate text-[13px] font-medium text-ink-gray-9" :title="item.item_name">{{ item.item_name }}</div>
									<div class="text-xs font-semibold text-accent">{{ total(item) }} boxes</div>
								</div>
								<button
									type="button"
									class="rounded p-1 text-ink-gray-5 hover:bg-surface-red-1 hover:text-ink-red-4"
									title="Return item to Packing Slip Items"
									aria-label="Return item to Packing Slip Items"
									@click="returnItem(state, cartonIndex, itemIndex, sizeTypes)"
								>
									<Icon name="close" :size="15" />
								</button>
							</div>
						</div>
						<div class="border-t border-outline-gray-1 bg-surface-cards px-3 py-2 text-right text-sm font-semibold text-ink-gray-9">
							Total boxes: {{ cartonBoxes(carton) }}
						</div>
					</article>
				</div>
			</section>
		</main>

		<Dialog v-model:open="isDiscardOpen" title="Clear Carton Slip?" description="Are you sure you want to clear the current changes?">
			<template #actions>
				<Button variant="ghost" @click="isDiscardOpen = false">Cancel</Button>
				<Button variant="danger" @click="discardChanges">Clear Changes</Button>
			</template>
		</Dialog>

		<Dialog v-model:open="isAssignOpen" :title="`Carton Conversion For ${pendingMove?.item?.item_name || ''}`" size="lg">
			<div v-if="pendingMove" class="grid gap-4" data-carton-assign>
				<div class="flex flex-wrap items-end gap-3">
					<Select v-model="pendingMove.targetCarton" class="min-w-48" label="Target Carton" :options="cartonOptions" />
				</div>
				<div class="overflow-auto rounded-md border border-outline-gray-2">
					<table class="w-full min-w-[620px] table-fixed border-collapse text-sm">
						<thead class="bg-surface-gray-2">
							<tr>
								<th class="w-52 border border-outline-gray-2 px-2 py-2 text-left">Item Name</th>
								<th v-for="key in keys(pendingMove.item)" :key="key" class="border border-outline-gray-2 px-1 py-2 text-center text-xs">
									{{ key === "default" ? "Quantity" : key }}
								</th>
								<th class="w-24 border border-outline-gray-2 px-1 py-2 text-center">Total</th>
							</tr>
						</thead>
						<tbody>
							<tr>
								<td rowspan="2" class="border border-outline-gray-2 px-2 py-2 font-medium">{{ pendingMove.item.item_name }}</td>
								<td v-for="key in keys(pendingMove.item)" :key="key" :class="tableCell" class="bg-surface-gray-1 tabular-nums">
									{{ pendingMove.item.qty[key] || "—" }}
								</td>
								<td :class="tableCell" class="bg-surface-gray-1 font-semibold">{{ total(pendingMove.item) }}</td>
							</tr>
							<tr>
								<td v-for="key in keys(pendingMove.item)" :key="key" class="border border-outline-gray-2 p-1">
									<input
										v-model.number="pendingMove.quantities[key]"
										@blur="pendingMove.quantities[key] = clampMoveQuantity(pendingMove.quantities[key], pendingMove.item.qty[key])"
										type="number"
										min="0"
										:max="Number(pendingMove.item.qty[key] || 0)"
										:disabled="!Number(pendingMove.item.qty[key] || 0)"
										:aria-label="`${key === 'default' ? 'Quantity' : key} to move`"
										class="h-8 w-full rounded-sm border border-outline-gray-2 bg-surface-cards px-1 text-center text-sm tabular-nums focus:border-accent focus:ring-2 focus:ring-accent-soft focus:outline-none disabled:bg-surface-gray-1 disabled:text-ink-gray-4"
									/>
								</td>
								<td :class="tableCell" class="font-semibold text-accent">{{ moveTotal }}</td>
							</tr>
						</tbody>
					</table>
				</div>
			</div>
			<template #footer>
				<Button variant="outline" @click="isAssignOpen = false">Close</Button>
				<Button variant="solid" @click="confirmAssignment">Submit</Button>
			</template>
		</Dialog>

		<Dialog v-model:open="isPreviewOpen" title="Carton Slip Preview" size="xl">
			<div class="grid gap-3" data-carton-preview>
				<div>
					<h3 class="text-base font-semibold text-ink-gray-9">{{ name }}</h3>
					<p class="text-xs text-ink-gray-5">{{ state.cartons.length }} cartons ready to save</p>
				</div>
				<div class="flex flex-wrap gap-3">
					<div v-for="carton in state.cartons" :key="carton.number" class="min-w-60 flex-1 rounded-lg border border-outline-gray-2 bg-surface-gray-1 p-3">
						<div class="mb-2 flex items-center justify-between gap-2">
							<strong>Carton {{ carton.number }}</strong>
							<span class="text-sm font-semibold text-accent">{{ cartonBoxes(carton) }} boxes</span>
						</div>
						<div class="space-y-1.5">
							<div v-for="item in carton.items" :key="item.key" class="flex justify-between gap-3 rounded bg-surface-cards px-2 py-1.5 text-sm">
								<span>{{ item.item_name }}</span>
								<strong>{{ total(item) }}</strong>
							</div>
						</div>
					</div>
				</div>
			</div>
			<template #footer>
				<Button variant="outline" @click="isPreviewOpen = false">Back</Button>
				<Button variant="solid" :loading="saving" @click="save"><Icon name="save" :size="14" />Save Carton Slip</Button>
			</template>
		</Dialog>
	</section>
</template>
