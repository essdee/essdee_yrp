<script setup>
import { computed, nextTick, onBeforeUnmount, ref, useTemplateRef, watch } from "vue"
import { getChatMessages, getChatMessagesCount } from "@/api/agent"
import { formatDatetime } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import { acquireSocket, releaseSocket } from "@/realtime/socket"
import { useBootStore } from "@/stores/boot"
import { useToastStore } from "@/stores/toast"
import { getMessageLabel, getMessageTone } from "./agent"
import ChatPointsDialog from "./ChatPointsDialog.vue"

/** Fusion's chat dialog: messages oldest to newest, opened at the latest; older ones load 50 at a time from the
 * button or on scrolling to the top. A point message opens its Point Details. */
const props = defineProps({ name: { type: String, required: true } })
const open = defineModel("open", { type: Boolean, default: false })
const toast = useToastStore()
const scroller = useTemplateRef("scroller")
const messages = ref([])
const hasMore = ref(false)
const isLoading = ref(false)
const pointMessage = ref("")
const isPointsOpen = ref(false)
const socket = acquireSocket(useBootStore().socket)
let sequence = 0
const shown = computed(() => [...messages.value].reverse())

async function load({ reset = false } = {}) {
	if (isLoading.value && !reset) return false
	const current = ++sequence
	const name = props.name
	const offset = reset ? 0 : messages.value.length
	isLoading.value = true
	try {
		const [rows, count] = await Promise.all([getChatMessages(name, offset), getChatMessagesCount(name)])
		if (current !== sequence || name !== props.name || !open.value) return false
		messages.value = reset ? rows : [...messages.value, ...rows]
		hasMore.value = count > messages.value.length
		return true
	} catch (error) {
		if (current !== sequence) return false
		toast.error("Chat details failed", error?.message || "Unable to load chat messages.")
		return false
	} finally {
		if (current === sequence) isLoading.value = false
	}
}

async function loadOlder() {
	if (isLoading.value || !hasMore.value) return
	const height = scroller.value?.scrollHeight ?? 0
	if (!(await load())) return
	await nextTick()
	if (scroller.value) scroller.value.scrollTop += scroller.value.scrollHeight - height
}

function onScroll(event) {
	if (event.currentTarget.scrollTop <= 24) loadOlder()
}

function openPoints(message) {
	if (message.message_type === "Chat") return
	pointMessage.value = message.name
	isPointsOpen.value = true
}

async function refresh() {
	if (!open.value) return
	if (!(await load({ reset: true }))) return
	await nextTick()
	if (scroller.value) scroller.value.scrollTop = scroller.value.scrollHeight
}
const onMessage = (payload) => { if (payload?.chat === props.name) refresh() }
const listeners = { connect: refresh, mobile_chat_message: onMessage, mobile_chat_update: onMessage, mobile_chat_list: onMessage, partner_chat_update: refresh }
for (const [event, handler] of Object.entries(listeners)) socket.on(event, handler)
watch(() => [open.value, props.name], ([opened]) => {
	sequence += 1
	isLoading.value = false
	messages.value = []
	hasMore.value = false
	if (opened) refresh()
}, { immediate: true })
onBeforeUnmount(() => {
	sequence += 1
	for (const [event, handler] of Object.entries(listeners)) socket.off(event, handler)
	releaseSocket()
})

</script>

<template>
	<Dialog v-model:open="open" :title="`Chat ${name}`" size="lg">
		<div ref="scroller" class="max-h-[65vh] min-h-[360px] space-y-2 overflow-y-auto bg-surface-gray-1 p-4 [scrollbar-gutter:stable]" data-chat-messages @scroll.passive="onScroll">
			<div v-if="hasMore" class="text-center">
				<Button variant="ghost" class="text-xs" :loading="isLoading" @click="loadOlder">Load older messages</Button>
			</div>
			<div v-for="message in shown" :key="message.name" class="flex" :class="message.from === 'Customer' ? 'justify-end' : 'justify-start'">
				<button
					type="button"
					class="max-w-[78%] rounded-xl border px-3 py-2 text-left text-sm shadow-sm"
					:class="[getMessageTone(message), message.message_type === 'Chat' ? 'cursor-text' : 'cursor-pointer hover:brightness-95']"
					:disabled="message.message_type === 'Chat'"
					:data-message="message.name"
					@click="openPoints(message)"
				>
					<p class="font-medium break-words whitespace-pre-wrap">{{ getMessageLabel(message) }}</p>
					<p v-if="message.points_status" class="mt-1 text-[10px] opacity-80">Status: {{ message.points_status }}</p>
					<p class="mt-1 text-[10px] opacity-70">{{ formatDatetime(message.creation) }}</p>
				</button>
			</div>
			<p v-if="isLoading && !messages.length" class="py-10 text-center text-sm text-ink-gray-5">Loading messages…</p>
			<p v-if="!isLoading && !messages.length" class="py-10 text-center text-sm text-ink-gray-5">No messages found</p>
		</div>
		<ChatPointsDialog v-if="pointMessage" :key="pointMessage" v-model:open="isPointsOpen" :name="pointMessage" />
	</Dialog>
</template>
