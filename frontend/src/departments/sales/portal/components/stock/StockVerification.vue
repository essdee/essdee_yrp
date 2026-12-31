<script setup>
import { computed, ref } from "vue"
import { getStockVerification } from "@/api/stock"
import { formatDatetime } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import ItemSizeGrid from "@/components/detail/grid/ItemSizeGrid.vue"
const item = ref(""), warehouse = ref(""), grid = ref(null), busy = ref(false), error = ref(""), updated = ref(null)
const states = [{ key: 'qty', label: 'Actual' }, { key: 'Draft', label: 'Draft' }, { key: 'Packing Initiated', label: 'Packing Initiated' }, { key: 'Packing Completed', label: 'Packing Completed' }]
const mismatch = computed(() => grid.value?.groups.some((g) => Object.keys(g.reserved).some((size) => Number(g.reserved[size]) !== states.slice(1).reduce((sum, state) => sum + Number(g[state.key]?.[size] || 0), 0))))
async function load() { busy.value = true; error.value = ''; try { grid.value = await getStockVerification(item.value, warehouse.value); updated.value = new Date() } catch (e) { error.value = e.message } finally { busy.value = false } }
</script>
<template><section class="space-y-4 overflow-auto p-3"><div class="flex flex-wrap items-end gap-3"><LinkInput v-model="item" doctype="Item" query-key="template" label="Item" /><LinkInput v-model="warehouse" doctype="Warehouse" query-key="leaf" label="Warehouse" /><Button :loading="busy" :disabled="!item || !warehouse" @click="load">Verify</Button><span class="text-xs text-ink-gray-5">Last refreshed: {{ formatDatetime(updated) }}<span v-if="mismatch" class="ml-2 text-ink-red-4">● mismatch</span></span></div><p v-if="error" role="alert" class="text-ink-red-4">{{ error }}</p><ItemSizeGrid v-if="grid" :grid="grid" :quantity-sets="states" /><p v-else class="p-10 text-center text-ink-gray-5">Select an item and warehouse to verify stock.</p></section></template>
