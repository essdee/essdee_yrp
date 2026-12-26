<script setup>
import { computed, reactive, ref, watch } from "vue"
import { RouterLink } from "vue-router"
import { createItemTag, getTemplate, updateTemplateCategorization } from "@/api/masters"
import IconButton from "@/components/common/IconButton.vue"
import FieldGrid from "@/components/detail/FieldGrid.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import MultiLinkInput from "@/components/ui/MultiLinkInput.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { useToastStore } from "@/stores/toast"
import { addTags, getCategorizationChanges, removeTag } from "./media"
import { getCategorization, getTemplateFields } from "./template"
import TemplateMedia from "./TemplateMedia.vue"

/** Masters > Items detail (Fusion ItemDetailDialog): fields, categorization and tags with Update, and media. */
const toast = useToastStore()
const { name, isOpen } = useRouteDocument()
const { data, isLoading, error, load } = useDetailLoader(getTemplate, "Something went wrong")
const canEdit = computed(() => Boolean(data.value?.permissions.can_edit))
const editedValues = reactive({})
const editedTags = ref(null)
const tags = computed(() => editedTags.value ?? data.value?.tags ?? [])
const changes = computed(() => data.value && getCategorizationChanges(data.value, editedValues, editedTags.value))
const newTag = ref("")
const isCreatingTag = ref(false)
const isSaving = ref(false)

function resetEdits() {
	for (const key of Object.keys(editedValues)) delete editedValues[key]
	editedTags.value = null
}

/** Update returns the fresh detail; edits start over from it. A media write keeps unsaved edits. */
function setDetail(detail) {
	data.value = detail
	resetEdits()
}

async function createTag() {
	const tag = newTag.value.trim()
	if (!tag) return
	isCreatingTag.value = true
	try {
		editedTags.value = addTags(tags.value, [await createItemTag(tag)])
		newTag.value = ""
		toast.success("Tag Created", `"${tag}" created successfully`)
	} catch (createError) {
		toast.error("Failed", createError?.message || "Could not create tag")
	} finally {
		isCreatingTag.value = false
	}
}

async function save() {
	if (!changes.value) return
	isSaving.value = true
	try {
		setDetail(await updateTemplateCategorization(data.value.name, data.value.modified, changes.value))
		toast.success("Saved", "Item details updated")
	} catch (saveError) {
		toast.error("Save Failed", saveError?.message || "Could not save changes")
	} finally {
		isSaving.value = false
	}
}

watch(name, (value) => {
	resetEdits()
	if (value) load(value)
}, { immediate: true })
</script>

<template>
	<Dialog v-model:open="isOpen" :title="data?.item_name || name" icon="package" size="panel">
		<template #header-extra>
			<IndicatorPill v-if="data" :label="canEdit ? 'Editable' : 'View only'" :color="canEdit ? 'green' : 'gray'" />
			<IndicatorPill v-if="data?.disabled" label="Disabled" color="gray" />
			<IndicatorPill v-if="data?.custom_deprecated" label="Deprecated" color="orange" />
			<IconButton
				v-if="data?.permissions.can_manage"
				:as="RouterLink"
				:to="{ name: 'template-edit', params: { name } }"
				icon="pencil"
				label="Edit Item"
				variant="ghost"
				data-template-edit
			/>
		</template>
		<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
			<div class="h-[96px] rounded-lg bg-surface-gray-2" />
			<div class="h-[120px] rounded-lg bg-surface-gray-2" />
		</div>
		<div v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">
			<p class="font-medium">Something went wrong</p>
			<p>{{ error }}</p>
		</div>
		<div v-else-if="data" class="flex flex-col gap-4" data-template-detail>
			<FieldGrid :fields="getTemplateFields(data)" />
			<section class="rounded-lg border border-outline-gray-2 bg-surface-white p-4" data-product-categories>
				<h3 class="mb-3 text-base font-semibold text-ink-gray-9">Categorization</h3>
				<div v-if="canEdit" class="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<div class="flex min-w-0 flex-col gap-1">
						<span class="text-[13px] font-medium text-ink-gray-5">Item Type</span>
						<span class="text-sm font-medium text-ink-gray-9">{{ data.yrp_item_type || "-" }}</span>
					</div>
					<LinkInput
						v-for="row in data.categories"
						:key="row.category"
						:label="row.label || row.category"
						:placeholder="`Select ${row.category}...`"
						doctype="YRP Item Category"
						query-key="value"
						:filters="{ parent_yrp_item_category: row.category }"
						:model-value="row.category in editedValues ? editedValues[row.category] : row.value || ''"
						@update:model-value="editedValues[row.category] = $event"
					/>
				</div>
				<dl v-else class="grid grid-cols-1 gap-y-2 sm:grid-cols-2 sm:gap-x-6">
					<div v-for="row in getCategorization(data)" :key="row.label" class="flex min-w-0 justify-between gap-3 border-b border-outline-gray-1 pb-2">
						<dt class="text-sm text-ink-gray-5">{{ row.label }}</dt>
						<dd class="truncate text-sm font-medium text-ink-gray-9">{{ row.value }}</dd>
					</div>
				</dl>
			</section>
			<section class="flex flex-col gap-2 rounded-lg border border-outline-gray-2 bg-surface-white p-4" data-template-tags>
				<h3 class="flex items-center gap-1.5 text-base font-semibold text-ink-gray-9"><Icon name="tag" :size="14" />Tags</h3>
				<div class="flex flex-wrap gap-1.5">
					<span v-for="tag in tags" :key="tag" class="inline-flex items-center gap-1 rounded-full border border-accent/15 bg-accent/8 py-1 pr-1.5 pl-2.5 text-xs font-medium text-accent" data-tag>
						{{ tag }}
						<button v-if="canEdit" type="button" class="flex size-4 items-center justify-center rounded-full hover:bg-accent/15" :aria-label="`Remove ${tag}`" @click="editedTags = removeTag(tags, tag)">
							<Icon name="close" :size="10" />
						</button>
					</span>
					<span v-if="!tags.length" class="text-xs text-ink-gray-5">No tags</span>
				</div>
				<div v-if="canEdit" class="flex flex-wrap items-end gap-2">
					<MultiLinkInput class="min-w-48 flex-1" doctype="Tag" placeholder="Search tags..." :model-value="[]" @update:model-value="editedTags = addTags(tags, $event)" />
					<div class="flex items-center gap-1">
						<Input v-model="newTag" class="w-28" placeholder="New tag..." @keydown.enter.prevent="createTag" />
						<Button variant="solid" :disabled="!newTag.trim()" :loading="isCreatingTag" aria-label="Create tag" @click="createTag"><Icon v-if="!isCreatingTag" name="plus" :size="12" /></Button>
					</div>
				</div>
			</section>
			<TemplateMedia :detail="data" :can-edit="canEdit" @update="data = $event" />
		</div>
		<template v-if="canEdit" #footer>
			<Button variant="solid" :disabled="!changes" :loading="isSaving" data-template-update @click="save"><Icon v-if="!isSaving" name="save" :size="14" />Update</Button>
		</template>
	</Dialog>
</template>
