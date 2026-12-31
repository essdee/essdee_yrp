<script setup>
import { computed, ref, watch } from "vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Select from "@/components/ui/Select.vue"

/** Fusion "Select Naming Series": the system default or one item-group series of the packed items. */
const props = defineProps({ options: { type: Array, default: () => [] } })
const emit = defineEmits(["continue"])
const open = defineModel("open", { type: Boolean, default: false })
const selected = ref("")
const choices = computed(() => props.options.map((option) => ({ label: `${option.item_group} · ${option.naming_series}`, value: option.naming_series })))

watch(open, (value) => value && (selected.value = ""))
</script>

<template>
	<Dialog v-model:open="open" title="Select Naming Series" size="form">
		<Select v-model="selected" label="Custom Naming Series" placeholder="System default" :options="choices" />
		<template #footer>
			<Button variant="outline" @click="open = false">Cancel</Button>
			<Button variant="solid" @click="emit('continue', selected || null)">Continue</Button>
		</template>
	</Dialog>
</template>
