<script setup>
import { computed, onMounted, ref } from "vue"
import { getDistributorStock } from "@/api/distributor-stock"
import { formatDatetime } from "@/components/list/format"
import IconButton from "@/components/common/IconButton.vue"
import ItemSizeGridSection from "@/components/detail/grid/ItemSizeGridSection.vue"
import Icon from "@/components/ui/Icon.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Spinner from "@/components/ui/Spinner.vue"

/** Fusion DistributorStockView: one size grid per distributor, the distributor picker and Refresh in the header. */
const snapshots = ref([])
const customer = ref("")
const isLoading = ref(false)
const error = ref("")
const visible = computed(() => snapshots.value.filter((row) => !customer.value || row.customer === customer.value))
const customerFilters = computed(() => ({ name: ["in", snapshots.value.map((row) => row.customer)] }))

/** Fusion's "Updated by X on date", with either part left out when unknown. */
function getUpdatedText(snapshot) {
	const when = snapshot.last_updated ? formatDatetime(snapshot.last_updated) : ""
	const who = snapshot.last_updated_by
	if (who && when) return `Updated by ${who} on ${when}`
	if (when) return `Updated on ${when}`
	return who ? `Updated by ${who}` : ""
}

async function load() {
	isLoading.value = true
	error.value = ""
	try {
		snapshots.value = await getDistributorStock()
	} catch (failure) {
		error.value = failure?.message || "Unable to load distributor stock."
	} finally {
		isLoading.value = false
	}
}

onMounted(load)
</script>

<template>
	<section class="flex min-h-0 flex-col overflow-auto px-4 py-4 sm:px-5" data-distributor-stock>
		<Teleport defer to="[data-workspace-header-slot]">
			<LinkInput v-model="customer" doctype="Customer" placeholder="All distributors" :filters="customerFilters" class="w-48 sm:w-64" />
			<IconButton icon="refresh" label="Refresh" :loading="isLoading" @click="load" />
		</Teleport>
		<div v-if="isLoading && !snapshots.length" class="flex justify-center py-16 text-ink-gray-5"><Spinner :size="20" /></div>
		<p v-else-if="error" class="rounded-lg border border-outline-red-2 bg-surface-red-1 px-4 py-3 text-sm text-ink-red-4" role="alert">{{ error }}</p>
		<div v-else-if="!visible.length" class="flex flex-col items-center gap-2 py-16 text-center" data-empty>
			<Icon name="boxes" :size="28" class="text-ink-gray-4" />
			<p class="font-semibold text-ink-gray-8">No distributor stock</p>
			<p class="text-sm text-ink-gray-5">No stock snapshots have been recorded yet.</p>
		</div>
		<div v-else class="space-y-6">
			<article v-for="snapshot in visible" :key="snapshot.customer" class="overflow-hidden rounded-lg border border-outline-gray-2">
				<div class="flex flex-wrap items-center justify-between gap-1 border-b border-outline-gray-2 bg-surface-gray-1 px-3 py-2">
					<div>
						<p class="text-sm font-semibold leading-tight text-ink-gray-9">{{ snapshot.customer_name || snapshot.customer }}</p>
						<p v-if="snapshot.sales_person" class="text-xs leading-tight text-ink-gray-5">Sales Person: {{ snapshot.sales_person_name || snapshot.sales_person }}</p>
					</div>
					<p v-if="getUpdatedText(snapshot)" class="text-xs text-ink-gray-5">{{ getUpdatedText(snapshot) }}</p>
				</div>
				<ItemSizeGridSection :grid="snapshot.grid" :sortable="false" column-totals compact />
			</article>
		</div>
	</section>
</template>
