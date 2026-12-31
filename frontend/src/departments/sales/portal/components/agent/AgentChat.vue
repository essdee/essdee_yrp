<script setup>
import { onMounted, ref } from "vue"
import { getChats, getChatsCount } from "@/api/agent"
import CustomerName from "@/components/customer/CustomerName.vue"
import ListFilters from "@/components/list/ListFilters.vue"
import { toFrappeFilters } from "@/components/list/filters"
import { formatDatetime } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import { useToastStore } from "@/stores/toast"
import { chatFilters } from "./chat-filters"
import { createLatest } from "./agent"
import ChatDialog from "./ChatDialog.vue"

/** Fusion's AgentChatTab: customer and retailer chats, newest activity first, 50 at a time ("Load More"). */
const toast = useToastStore()
const values = ref({})
const chats = ref([])
const hasMore = ref(false)
const isLoading = ref(false)
const selected = ref("")
const isOpen = ref(false)

const latest = createLatest()

/** A reset (filters, Reload) supersedes a running load, whose late answer is then dropped. */
async function load(reset = false) {
	if (!reset && isLoading.value) return
	const current = latest.next()
	isLoading.value = true
	const filters = toFrappeFilters({ filters: chatFilters }, values.value)
	const start = reset ? 0 : chats.value.length
	try {
		const [rows, count] = await Promise.all([getChats(filters, start), getChatsCount(filters)])
		if (!latest.isLatest(current)) return
		chats.value = reset ? rows : [...chats.value, ...rows]
		hasMore.value = count > chats.value.length
	} catch (error) {
		if (latest.isLatest(current)) toast.error("Chat list failed", error?.message || "Unable to load chats.")
	} finally {
		if (latest.isLatest(current)) isLoading.value = false
	}
}

function applyFilters(next) {
	values.value = next
	load(true)
}

function openChat(name) {
	selected.value = name
	isOpen.value = true
}

onMounted(() => load(true))
</script>

<template>
	<section class="flex h-full min-h-0 flex-col gap-3" data-agent-chat>
		<div class="flex items-center justify-end gap-2 rounded-lg border border-outline-gray-1 p-3">
			<ListFilters :filters="chatFilters" :values="values" drawer clear-applies title="Agent Chat Filters" @replace="applyFilters" />
			<Button variant="outline" :loading="isLoading" @click="load(true)"><Icon v-if="!isLoading" name="refresh" :size="14" /> Reload</Button>
		</div>
		<div class="min-h-0 flex-1 overflow-y-auto rounded-lg border border-outline-gray-1 bg-surface-cards">
			<div
				v-for="chat in chats"
				:key="chat.name"
				role="button"
				tabindex="0"
				class="flex w-full cursor-pointer items-center justify-between gap-3 border-b border-outline-gray-1 p-3 text-left hover:bg-surface-gray-1"
				:data-chat="chat.name"
				@click="openChat(chat.name)"
				@keydown.enter.self="openChat(chat.name)"
			>
				<span class="flex min-w-0 items-center gap-3">
					<span class="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-gray-2 text-accent"><Icon name="message" :size="16" /></span>
					<span class="min-w-0">
						<span class="block truncate font-semibold text-ink-gray-9"><CustomerName :customer="chat.customer" :label="chat.customer_name || chat.customer" /></span>
						<span class="block truncate text-xs text-ink-gray-5">{{ chat.retailer_name || chat.retailer }}</span>
					</span>
				</span>
				<span class="shrink-0 text-xs text-ink-gray-5">{{ formatDatetime(chat.modified) }}</span>
			</div>
			<p v-if="!isLoading && !chats.length" class="p-12 text-center text-sm text-ink-gray-5">No chats found</p>
			<div v-if="hasMore" class="flex justify-center p-3"><Button variant="solid" :loading="isLoading" @click="load()">Load More</Button></div>
		</div>
		<ChatDialog v-if="selected" :key="selected" v-model:open="isOpen" :name="selected" />
	</section>
</template>
