<script setup>
import { computed, ref, watch } from "vue"
import { cancelStockEntry, getStockEntry } from "@/api/stock"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import { useToastStore } from "@/stores/toast"
import FieldGrid from "../detail/FieldGrid.vue"
import ItemSizeGridSection from "../detail/grid/ItemSizeGridSection.vue"
import { getCreatedText, getStockEntryFields } from "./stock"

/** Fusion StockEntryDetailDialog: the entry's facts, its items by size, Comments, and Cancel Entry. */
const emit = defineEmits(["changed"])
const { name, isOpen, close } = useRouteDocument()
const toast = useToastStore()
const { data, isLoading, error, load, isLoadedFor } = useDetailLoader(getStockEntry, "Unable to load the stock entry.")
const isConfirmOpen = ref(false)
const isCancelling = ref(false)
const fields = computed(() => getStockEntryFields(data.value))

async function cancel() {
	isCancelling.value = true
	try {
		data.value = await cancelStockEntry(name.value)
		isConfirmOpen.value = false
		toast.success("Stock entry cancelled")
		emit("changed")
	} catch {
		// The API call already showed the error.
	} finally {
		isCancelling.value = false
	}
}

watch(name, (value) => value && load(value), { immediate: true })
</script>

<template>
	<Dialog v-model:open="isOpen" title="Stock Entry" size="xl">
		<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
			<div class="h-[120px] rounded-lg bg-surface-gray-2" />
			<div class="h-[240px] rounded-lg bg-surface-gray-2" />
		</div>
		<p v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">{{ error }}</p>
		<div v-else-if="data" class="flex flex-col gap-4">
			<FieldGrid :fields="fields" :columns="5" />
			<ItemSizeGridSection :grid="data.grid" set="original" show-total compact />
			<div v-if="data.comments" class="rounded-md border border-outline-gray-2 p-3 text-sm" data-entry-comments>
				<span class="text-xs text-ink-gray-5">Comments</span>
				<p class="mt-1 whitespace-pre-wrap text-ink-gray-9">{{ data.comments }}</p>
			</div>
			<p class="text-xs text-ink-gray-5">{{ getCreatedText(data) }}</p>
		</div>
		<template #footer>
			<Button v-if="data?.can_cancel && isLoadedFor(name)" variant="danger-outline" @click="isConfirmOpen = true">Cancel Entry</Button>
			<Button variant="outline" @click="close">Close</Button>
		</template>
	</Dialog>
	<Dialog v-model:open="isConfirmOpen" title="Cancel Stock Entry" size="sm">
		<p class="text-sm text-ink-gray-8" data-confirm-message>Cancel {{ name }}?</p>
		<template #footer>
			<Button variant="ghost" :disabled="isCancelling" @click="isConfirmOpen = false">Close</Button>
			<Button variant="danger" :loading="isCancelling" @click="cancel">Cancel Entry</Button>
		</template>
	</Dialog>
</template>
