<script setup>
import { ref } from "vue"
import { useRouter } from "vue-router"
import RunReportView from "@/components/report/RunReportView.vue"
import { useReportQuery } from "@/components/report/useReportQuery"
import Button from "@/components/ui/Button.vue"
import { can } from "@/permissions"
import { useRecommendationsStore } from "@/stores/recommendations"
import RecommendationQueue from "./RecommendationQueue.vue"

/** Fusion ItemwisePendingReport: the Pending report, or the recommendation queue for the same partner and type. */
const props = defineProps({ config: { type: Object, required: true } })

const router = useRouter()
const store = useRecommendationsStore()
const { filters } = useReportQuery(props.config)
const mode = ref("pending")
const canManage = can("components.orderTabs.managePendingRecommendations")
const canApply = canManage && can("pages.orderProcess")
const report = { ...props.config, view: undefined }
const modes = [{ value: "pending", label: "Pending" }, { value: "recommendations", label: "Recommendations" }]

function accept(customer) {
	if (!canApply) return
	store.accept(customer)
	router.push({ name: "order-process" })
}
</script>

<template>
	<div class="flex h-full min-h-0 flex-col gap-2" data-itemwise-pending>
		<RunReportView v-if="mode === 'pending'" class="min-h-0 flex-1" :config="report">
			<template v-if="canManage" #lead>
				<div class="flex gap-2" role="tablist">
					<Button v-for="option in modes" :key="option.value" :variant="mode === option.value ? 'solid' : 'outline'" :aria-selected="mode === option.value" role="tab" @click="mode = option.value">{{ option.label }}</Button>
				</div>
			</template>
		</RunReportView>
		<template v-else>
			<div class="flex gap-2" role="tablist">
				<Button v-for="option in modes" :key="option.value" :variant="mode === option.value ? 'solid' : 'outline'" :aria-selected="mode === option.value" role="tab" @click="mode = option.value">{{ option.label }}</Button>
			</div>
			<div class="min-h-0 flex-1 overflow-auto">
				<RecommendationQueue :sales-partner="filters.sales_partner || ''" :order-type="filters.order_type || ''" :warehouses="filters.warehouse || []" :can-manage="canManage" :can-apply="canApply" @accept="accept" />
			</div>
		</template>
	</div>
</template>
