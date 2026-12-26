<script setup>
import { computed, onMounted, ref, watch } from "vue"
import { RouterLink, useRoute } from "vue-router"
import { fromSalesRouteName } from "@/router/sales-route-names"
import { getFabricBills } from "@/api/fabric-bills"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import Input from "@/components/ui/Input.vue"
import Spinner from "@/components/ui/Spinner.vue"
import { getBillCard } from "./fabric-bills"

/** Phone-first card list of Fabric Bills in one status; a card opens the bill. */
const props = defineProps({ status: { type: String, required: true } })

const PAGE = 20
const route = useRoute()
const rows = ref([])
const search = ref("")
const hasMore = ref(false)
const isLoading = ref(false)
const error = ref("")
const cards = computed(() => rows.value.map(getBillCard))
let controller = null
let timer = null

async function load({ append = false } = {}) {
	controller?.abort()
	controller = new AbortController()
	isLoading.value = true
	error.value = ""
	try {
		const result = await getFabricBills({ status: props.status, search: search.value.trim(), start: append ? rows.value.length : 0, pageLength: PAGE }, { signal: controller.signal })
		rows.value = append ? [...rows.value, ...(result?.rows ?? [])] : (result?.rows ?? [])
		hasMore.value = Boolean(result?.has_more)
	} catch (failure) {
		if (failure?.name === "AbortError") return
		error.value = failure?.message || "Unable to load fabric bills."
	} finally {
		isLoading.value = false
	}
}

watch(search, () => {
	clearTimeout(timer)
	timer = setTimeout(load, 400)
})
// Coming back from the create or edit sheet shows the saved bill.
watch(() => route.name, (name, previous) => {
	if (fromSalesRouteName(name) === "fabric-bills" && previous && previous !== name) load()
})
onMounted(load)
</script>

<template>
	<section class="flex min-h-0 flex-col gap-3 overflow-y-auto p-3 sm:p-4" :data-fabric-bill-list="status">
		<Input v-model="search" type="search" icon="search" placeholder="Search bill, lot, process or supplier" aria-label="Search fabric bills" />

		<p v-if="error" role="alert" class="rounded-lg border border-outline-red-2 bg-surface-red-1 p-3 text-sm text-ink-red-4">{{ error }}</p>

		<ul class="flex flex-col gap-2.5" aria-live="polite">
			<li v-for="card in cards" :key="card.name">
				<RouterLink
					:to="{ name: 'fabric-bill-detail', params: { name: card.name }, query: route.query }"
					class="flex min-h-20 items-stretch gap-3 rounded-xl border border-outline-gray-1 bg-surface-cards p-2.5 active:bg-surface-gray-2"
					:data-fabric-bill="card.name"
				>
					<span class="grid size-16 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-gray-2 text-ink-gray-5">
						<img v-if="card.thumbnail" :src="card.thumbnail" alt="" loading="lazy" class="size-full object-cover" />
						<Icon v-else name="image" :size="22" />
					</span>
					<span class="flex min-w-0 flex-1 flex-col gap-0.5">
						<span class="flex items-center justify-between gap-2">
							<span class="truncate text-sm font-semibold text-ink-gray-9">{{ card.name }}</span>
							<span
								class="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium"
								:class="card.status === 'Closed' ? 'bg-surface-green-1 text-ink-green-3' : 'bg-surface-amber-1 text-ink-amber-3'"
							>{{ card.status }}</span>
						</span>
						<span class="truncate text-[13px] text-ink-gray-8"><span class="text-ink-gray-5">Lots </span>{{ card.lots }}</span>
						<span class="truncate text-[13px] text-ink-gray-8">{{ card.process }} · {{ card.supplier }}</span>
						<span class="flex min-w-0 items-center gap-2 text-xs whitespace-nowrap text-ink-gray-5">
							<span class="inline-flex shrink-0 items-center gap-1"><Icon name="camera" :size="12" />{{ card.images }}</span>
							<span class="shrink-0">{{ card.date }}</span>
						</span>
						<span v-if="card.workOrder" class="truncate text-xs text-ink-gray-6">WO {{ card.workOrder }}
						</span>
					</span>
				</RouterLink>
			</li>
		</ul>

		<div v-if="isLoading" class="flex justify-center py-4"><Spinner /></div>
		<p v-else-if="!cards.length && !error" class="py-10 text-center text-sm text-ink-gray-5" data-fabric-bill-empty>No {{ status.toLowerCase() }} fabric bills.</p>
		<Button v-if="hasMore && !isLoading" block class="min-h-11" @click="load({ append: true })">Load more</Button>
	</section>
</template>
