<script setup>
import { computed, watch } from "vue"
import { useRoute } from "vue-router"
import { getRetailOrder } from "@/api/retail"
import Dialog from "@/components/ui/Dialog.vue"
import IndicatorPill from "@/components/ui/IndicatorPill.vue"
import { useDetailLoader } from "@/composables/useDetailLoader"
import { useRouteDocument } from "@/composables/useRouteDocument"
import FieldGrid from "../FieldGrid.vue"
import ItemSizeGrid from "../grid/ItemSizeGrid.vue"
import { getRetailOrderBadge, getRetailOrderFields, ORDER_QUANTITY_SETS } from "./fields"


const { name, isOpen } = useRouteDocument()
const route = useRoute()
const { data, isLoading, error, load } = useDetailLoader(getRetailOrder, "Failed to load retail order")
const doc = computed(() => data.value?.doc)
const summaryRoute = (summary) => ({ name: "retail-summaries-detail", params: { name: summary }, query: route.query })
const fields = computed(() => getRetailOrderFields(doc.value, data.value.names, summaryRoute))

watch(name, (value) => value && load(value), { immediate: true })
</script>

<template>
	<Dialog v-model:open="isOpen" :title="`Retail Order ${name}`" size="document">
		<template v-if="doc && !isLoading" #header-extra>
			<IndicatorPill v-bind="getRetailOrderBadge(doc)" />
		</template>
		<div v-if="isLoading" class="flex animate-pulse flex-col gap-3" aria-busy="true">
			<div class="h-[120px] rounded-lg bg-surface-gray-2" />
			<div class="h-[240px] rounded-lg bg-surface-gray-2" />
		</div>
		<p v-else-if="error" class="rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-sm text-ink-red-4" role="alert">{{ error }}</p>
		<div v-else-if="doc" class="flex flex-col gap-4">
			<FieldGrid :fields="fields" :columns="3" />
			<ItemSizeGrid :grid="data.grid" :quantity-sets="ORDER_QUANTITY_SETS" compact />
		</div>
	</Dialog>
</template>
