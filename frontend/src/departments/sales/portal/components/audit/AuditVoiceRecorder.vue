<script setup>
import { onBeforeUnmount, ref } from "vue"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import { useToastStore } from "@/stores/toast"
import { formatElapsed, getRecorderFormat } from "./audit"

/** A voice proof: record with the browser's MediaRecorder (tap to start, tap to stop), emitted as an audio file. */
defineProps({ disabled: Boolean })
const emit = defineEmits(["recorded"])
const toast = useToastStore()
const isRecording = ref(false)
/** Waiting for the microphone permission: a second tap must not open a second stream. */
const isStarting = ref(false)
const elapsed = ref(0)
let recorder = null
let stream = null
let timer = null
let startedAt = 0

const isSupported = () => Boolean(globalThis.MediaRecorder && globalThis.navigator?.mediaDevices?.getUserMedia)

function stopStream() {
	clearInterval(timer)
	timer = null
	stream?.getTracks().forEach((track) => track.stop())
	stream = null
}

async function start() {
	if (!isSupported()) return toast.warn("Voice recording", "This browser cannot record audio. Pick an audio file instead.")
	if (isStarting.value) return
	isStarting.value = true
	try {
		stream = await navigator.mediaDevices.getUserMedia({ audio: true })
	} catch {
		return toast.warn("Voice recording", "Allow the microphone to record a voice proof.")
	} finally {
		isStarting.value = false
	}
	const format = getRecorderFormat()
	const chunks = []
	recorder = new MediaRecorder(stream, format.mimeType ? { mimeType: format.mimeType } : undefined)
	recorder.ondataavailable = (event) => event.data?.size && chunks.push(event.data)
	recorder.onstop = () => {
		stopStream()
		isRecording.value = false
		const type = (recorder?.mimeType || format.mimeType || "audio/webm").split(";")[0]
		recorder = null
		if (!chunks.length) return
		const stamp = new Date().toISOString().replace(/\D/g, "").slice(0, 14)
		emit("recorded", new File(chunks, `voice-${stamp}.${format.extension}`, { type }))
	}
	recorder.start()
	startedAt = Date.now()
	elapsed.value = 0
	isRecording.value = true
	// The on-screen clock only; nothing is fetched.
	timer = setInterval(() => (elapsed.value = (Date.now() - startedAt) / 1000), 500)
}

function stop() {
	if (recorder?.state === "recording") recorder.stop()
	else stopStream()
}

onBeforeUnmount(() => {
	if (recorder) recorder.onstop = null
	if (recorder?.state === "recording") recorder.stop()
	stopStream()
})
</script>

<template>
	<Button v-if="isRecording" variant="danger" class="min-h-11" data-audit-voice-stop @click="stop">
		<Icon name="stop" :size="15" />Stop <span class="tabular-nums" data-audit-voice-elapsed>{{ formatElapsed(elapsed) }}</span>
	</Button>
	<Button v-else variant="outline" class="min-h-11" :disabled="disabled || isStarting" data-audit-voice-record @click="start">
		<Icon name="mic" :size="15" />Record voice
	</Button>
</template>
