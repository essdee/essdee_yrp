<script setup>
import MultiLinkInput from "@/components/ui/MultiLinkInput.vue"
import { collectionBucketLabels, PICKABLE_COLUMNS } from "@/config/reports/accounts"

const props = defineProps({ values: { type: Object, required: true }, showLabel: Boolean })
const model = defineModel({ type: Array, default: () => [] })
const search = async (text) => [...PICKABLE_COLUMNS, ...collectionBucketLabels(props.values.day_splitup)]
	.filter((label) => label.toLowerCase().includes(String(text ?? "").toLowerCase()))
	.map((value) => ({ value }))
</script>

<template>
	<MultiLinkInput v-model="model" doctype="Column" :label="showLabel ? 'Pick Columns' : ''" placeholder="Select Columns" :search="search" :values="values" />
</template>
