<script setup>
import { ref } from "vue"
import IconButton from "@/components/common/IconButton.vue"
import { captureScreenshot } from "@/utils/screenshot"
import { createPpoCapture } from "./ppo-capture"

const props = defineProps({
	values: { type: Object, required: true },
	result: { type: Object, required: true },
	getRows: { type: Function, required: true },
	ready: Boolean,
})
const busy = ref(false)

async function capture() {
	busy.value = true
	let node
	try {
		node = createPpoCapture(props.result, await props.getRows(), props.values.item)
		document.body.appendChild(node)
		await captureScreenshot(node, `PPO_Report_${String(props.values.item || "item").replace(/[^a-zA-Z0-9_-]/g, "_")}.png`)
	} finally {
		node?.remove()
		busy.value = false
	}
}
</script>

<template>
	<IconButton v-if="ready" icon="camera" label="Screenshot" :loading="busy" :disabled="busy" @click="capture" />
</template>
