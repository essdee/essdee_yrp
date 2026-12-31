<script setup>
import { computed, onBeforeUnmount, reactive, ref, useTemplateRef, watch } from "vue"
import { onBeforeRouteLeave, onBeforeRouteUpdate, useRoute, useRouter } from "vue-router"
import { schemeItemGroupsApi, schemesApi } from "@/api/masters"
import { formatNumber } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { canAccessItem } from "@/permissions"
import SchemeEditor from "./SchemeEditor.vue"
import SchemeItemGroupEditor from "./SchemeItemGroupEditor.vue"
import { VIEWS } from "./scheme"

/** Masters > Schemes: schemes, scheme item groups and their items with weightages in one window. */
const PAGE_LENGTH = 50
const page = ref(1)
let searchTimer
const APIS = { schemes: schemesApi, groups: schemeItemGroupsApi }
const STATUS = { Enabled: 0, Disabled: 1 }
const route = useRoute()
const router = useRouter()
const editor = useTemplateRef("editor")

const view = computed(() => (route.query.view === "groups" ? "groups" : "schemes"))
const name = computed(() => (route.query.new ? "" : String(route.query.name ?? "")))
const isOpen = computed(() => Boolean(route.query.new || route.query.name))
const canCreate = canAccessItem({ access: { policy: "components.masterActions.editSchemes" } })
const lists = reactive({ schemes: { rows: [], total: null }, groups: { rows: [], total: null } })
const filters = reactive({ status: "Enabled", sales_partner: "", packing_slip: false, item: "" })
const search = ref("")
const isLoading = ref(false)
let generation = 0

const serverFilters = computed(() => {
	const result = filters.status in STATUS ? [["disabled", "=", STATUS[filters.status]]] : []
	if (view.value === "groups") return filters.item ? [...result, ["item", "=", filters.item]] : result
	if (filters.sales_partner) result.push(["sales_partner", "=", filters.sales_partner])
	return filters.packing_slip ? [...result, ["allow_in_packing_slip", "=", 1]] : result
})
const list = computed(() => lists[view.value])
const shownRows = computed(() => list.value.rows)

async function load(key = view.value) {
	const current = ++generation
	const args = { filters: serverFilters.value, search: search.value.trim() }
	isLoading.value = true
	try {
		const [rows, total] = await Promise.all([APIS[key].api({ ...args, page_length: PAGE_LENGTH, start: (page.value - 1) * PAGE_LENGTH }), APIS[key].count(args)])
		if (current === generation) lists[key] = { rows, total }
	} catch {
		// the call has shown its toast
	} finally {
		if (current === generation) isLoading.value = false
	}
}

function reload() {
	page.value = 1
	load()
}
watch([view, serverFilters], reload, { immediate: true })
watch(search, () => {
	clearTimeout(searchTimer)
	searchTimer = setTimeout(reload, 300)
})
onBeforeUnmount(() => clearTimeout(searchTimer))

function confirmLeave() {
	return !editor.value?.isDirty() || window.confirm("You have unsaved changes. Discard them?")
}

/** Every way out of the open record (list, tabs, sidebar, back) asks before dropping unsaved edits. */
const isSameRecord = (to) => ["tab", "view", "name", "new"].every((key) => to.query[key] === route.query[key])
onBeforeRouteUpdate((to) => isSameRecord(to) || confirmLeave())
onBeforeRouteLeave(() => confirmLeave())

function warnBeforeUnload(event) {
	if (editor.value?.isDirty()) event.preventDefault()
}

window.addEventListener("beforeunload", warnBeforeUnload)
onBeforeUnmount(() => window.removeEventListener("beforeunload", warnBeforeUnload))

function open(nextView, nextName = "", isNew = false) {
	const query = { tab: route.query.tab, view: nextView }
	if (isNew) query.new = "1"
	else if (nextName) query.name = nextName
	router.replace({ query })
}

async function setView(nextView) {
	if (nextView === view.value) return
	if ((await router.replace({ query: { tab: route.query.tab, view: nextView } })) === undefined) search.value = ""
}

function onSaved(record) {
	router.replace({ query: { tab: route.query.tab, view: view.value, name: record.name } })
	load()
}
</script>

<template>
	<div class="grid min-h-0 flex-1 bg-surface-gray-1 lg:grid-cols-[minmax(300px,380px)_minmax(0,1fr)]" data-schemes-manager>
		<aside :class="isOpen && 'max-lg:hidden'" class="flex min-h-0 flex-col border-outline-gray-2 bg-surface-cards lg:border-r" data-schemes-list>
			<div class="grid gap-2 border-b border-outline-gray-1 p-3">
				<div class="grid grid-cols-2 gap-1 rounded-md bg-surface-gray-2 p-1" role="tablist">
					<button
						v-for="(config, key) in VIEWS"
						:key="key"
						type="button"
						role="tab"
						:aria-selected="view === key"
						:class="view === key ? 'bg-surface-cards text-ink-gray-9 shadow-sm' : 'text-ink-gray-6 hover:text-ink-gray-8'"
						class="rounded-sm px-2 py-1.5 text-[13px] font-semibold"
						@click="setView(key)"
					>
						{{ config.label }}<span v-if="lists[key].total !== null" class="ml-1 font-normal text-ink-gray-5 tabular-nums">{{ formatNumber(lists[key].total) }}</span>
					</button>
				</div>
				<div class="flex gap-2">
					<Input v-model="search" :placeholder="`Search ${VIEWS[view].label.toLowerCase()}`" class="min-w-0 flex-1" />
					<Button v-if="canCreate" variant="solid" :aria-label="`New ${VIEWS[view].singular}`" :title="`New ${VIEWS[view].singular}`" @click="open(view, '', true)"><Icon name="plus" :size="15" /></Button>
				</div>
				<div class="grid grid-cols-2 gap-2">
					<Select v-model="filters.status" :options="['Enabled', 'Disabled', 'All']" aria-label="Status" />
					<LinkInput v-if="view === 'groups'" v-model="filters.item" doctype="Item" placeholder="Has item" />
					<LinkInput v-else v-model="filters.sales_partner" doctype="Sales Partner" placeholder="Sales partner" />
				</div>
				<label v-if="view === 'schemes'" class="flex items-center gap-2 text-xs text-ink-gray-7">
					<input v-model="filters.packing_slip" type="checkbox" class="checkbox" />Allowed in Packing Slip only
				</label>
			</div>

			<div class="min-h-0 flex-1 overflow-y-auto" data-schemes-rows>
				<div v-if="isLoading && !list.rows.length" class="flex justify-center py-10"><Spinner :size="24" class="text-accent" /></div>
				<button
					v-for="row in shownRows"
					:key="row.name"
					type="button"
					:aria-current="row.name === name || undefined"
					:class="row.name === name ? 'bg-surface-blue-1' : 'hover:bg-surface-gray-1'"
					class="flex w-full flex-col gap-1 border-b border-outline-gray-1 px-3 py-2 text-left"
					@click="open(view, row.name)"
				>
					<span class="text-sm font-medium text-ink-gray-9">{{ row.name }}</span>
					<span class="flex flex-wrap gap-1">
						<IndicatorPill v-if="row.type" :label="row.type" color="blue" />
						<IndicatorPill v-if="row.disabled" label="Disabled" />
						<IndicatorPill v-if="row.allow_in_packing_slip" label="Packing Slip" color="orange" />
						<span v-if="row.description && !row.type" class="truncate text-xs text-ink-gray-5">{{ row.description }}</span>
					</span>
				</button>
				<p v-if="!isLoading && !shownRows.length" class="px-3 py-8 text-center text-sm text-ink-gray-5">No {{ VIEWS[view].label.toLowerCase() }} found</p>
			</div>
			<p class="border-t border-outline-gray-1 px-3 py-2 text-xs text-ink-gray-5 tabular-nums">
				{{ formatNumber(shownRows.length) }} of {{ formatNumber(list.total ?? 0) }}
			</p>
			<div class="flex justify-between p-2">
				<Button :disabled="isLoading || page === 1" @click="page--; load()">Previous</Button>
				<Button :disabled="isLoading || page * PAGE_LENGTH >= list.total" @click="page++; load()">Next</Button>
			</div>
		</aside>

		<main :class="!isOpen && 'max-lg:hidden'" class="min-h-0 overflow-y-auto p-3 sm:p-4">
			<Button variant="ghost" class="mb-2 lg:hidden" @click="open(view)"><Icon name="arrowLeft" :size="14" />{{ VIEWS[view].label }}</Button>
			<section v-if="isOpen" class="rounded-lg border border-outline-gray-2 bg-surface-cards">
				<SchemeEditor
					v-if="view === 'schemes'"
					ref="editor"
					:key="`scheme-${name}`"
					:name="name"
					:can-create="canCreate"
					@saved="onSaved"
					@open-group="open('groups', $event)"
				/>
				<SchemeItemGroupEditor v-else ref="editor" :key="`group-${name}`" :name="name" :can-create="canCreate" @saved="onSaved" @open-scheme="open('schemes', $event)" />
			</section>
			<div v-else class="flex flex-col items-center justify-center py-24 text-center">
				<span class="mb-4 grid size-16 place-items-center rounded-full bg-surface-gray-2 text-ink-gray-5"><Icon name="tag" :size="32" /></span>
				<h3 class="text-lg font-bold text-ink-gray-9">Select a {{ VIEWS[view].singular.toLowerCase() }}</h3>
				<p class="mt-2 max-w-xs text-sm text-ink-gray-5">Schemes give points per carton or unit on their item groups; each item group holds items with a weightage.</p>
			</div>
		</main>
	</div>
</template>
