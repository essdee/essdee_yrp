<script setup>
import { onMounted, ref } from "vue"
import OrderProcessCategorisation from "@/components/order-process/categorisation/OrderProcessCategorisation.vue"
import { getUncategorizedOrderItems } from "@/components/order-process/api"
import Button from "@/components/ui/Button.vue"
import OrderProcessPage from "./OrderProcessPage.vue"

/** Fusion OrderProcessView: Pending Order Categorisation first while aged lines wait, then the packing list. */
const isLoading = ref(true)
const error = ref("")
const items = ref([])
const sizeTypes = ref({})
const isComplete = ref(false)

async function load() {
	isLoading.value = true
	error.value = ""
	try {
		const response = await getUncategorizedOrderItems()
		items.value = response.items ?? []
		sizeTypes.value = response.size_types ?? {}
		isComplete.value = items.value.length === 0
	} catch (requestError) {
		error.value = requestError?.message || "Unable to load the order process."
		items.value = []
		isComplete.value = false
	} finally {
		isLoading.value = false
	}
}

onMounted(load)
</script>

<template>
	<div class="flex h-full min-h-0 flex-col">
		<div v-if="isLoading" class="grid flex-1 content-start gap-3 overflow-hidden p-3 sm:p-4" role="status" aria-label="Loading order process">
			<div class="h-8 w-56 animate-pulse rounded-lg bg-surface-gray-2" />
			<div v-for="index in 3" :key="index" class="h-36 animate-pulse rounded-xl bg-surface-gray-2" />
		</div>
		<div v-else-if="error" class="grid flex-1 place-items-center p-4">
			<div class="max-w-lg rounded-md border border-outline-red-2 bg-surface-red-1 p-4 text-center">
				<p class="text-sm text-ink-red-4" role="alert">{{ error }}</p>
				<Button class="mt-3" variant="outline" @click="load">Retry</Button>
			</div>
		</div>
		<OrderProcessPage v-else-if="isComplete" />
		<OrderProcessCategorisation v-else :items="items" :size-types="sizeTypes" @complete="load" />
	</div>
</template>
