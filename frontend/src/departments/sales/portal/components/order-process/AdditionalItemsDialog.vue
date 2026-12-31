<script setup>
import { ref, watch } from "vue"
import OrderItemsEditor from "@/components/orders/OrderItemsEditor.vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"

/** Fusion AdditionalPackingSlipItemsDialog: order item lines that are not linked to a pending order. */
const emit = defineEmits(["add"])
const open = defineModel("open", { type: Boolean, default: false })
const items = ref([])
const sizeTypes = ref({})

watch(open, (value) => {
	if (value) items.value = []
})

function submit() {
	if (!items.value.length) return
	emit("add", { items: items.value, sizeTypes: sizeTypes.value })
	open.value = false
}
</script>

<template>
	<Dialog v-model:open="open" title="Add Additional Order Items" size="xl">
		<p class="mb-3 text-sm text-ink-gray-5">Add items that are not linked to a pending order.</p>
		<OrderItemsEditor v-model="items" v-model:size-types="sizeTypes" uom="Boxes" :has-comments="false" />
		<template #footer>
			<Button variant="outline" @click="open = false">Cancel</Button>
			<Button variant="solid" :disabled="!items.length" @click="submit">
				Add {{ items.length || "" }} Item{{ items.length === 1 ? "" : "s" }}
			</Button>
		</template>
	</Dialog>
</template>
