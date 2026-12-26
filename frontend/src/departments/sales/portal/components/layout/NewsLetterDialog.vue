<script setup>
import { computed, onBeforeUnmount, ref, watch } from "vue"
import { useRoute } from "vue-router"
import { acknowledgeNewsLetter, getPendingNewsLetters } from "@/api/news-letter"
import { notifyError } from "@/api/notify"
import { sanitizePrintHtml } from "@/utils/html-sanitizer"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import { acquireSocket, releaseSocket } from "@/realtime/socket"
import { useBootStore } from "@/stores/boot"
import { useSessionStore } from "@/stores/session"
import { fromSalesRouteName } from "@/router/sales-route-names"
import { decodeStoredHtml, getNewsLetterRoute } from "./news-letter"

/** Fusion NewsLetterDialog: on each route change, unread news letters for the page show one at a time until "Okay".
 * The boot says whether the user has any unread letter; only then does a page ask for its own. */
const UPDATE_EVENT = "partner_news_letter_update"
const route = useRoute()
const boot = useBootStore()
const session = useSessionStore()
const queue = ref([])
const acknowledging = ref(false)
const active = computed(() => queue.value[0] ?? null)
const description = computed(() => sanitizePrintHtml(decodeStoredHtml(active.value?.description)))
let requestSequence = 0
/** After one failed check the dialog stops asking, so a broken setup toasts once and not on every page. */
let hasFailed = false

async function refresh() {
	const request = ++requestSequence
	queue.value = []
	/** Fusion's Access Denied is a public route, so it shows no news letter either. */
	const isShell = route.matched.length && !route.meta.public && fromSalesRouteName(route.name) !== "access-denied"
	if (hasFailed || !boot.hasNewsLetters || !session.isLoggedIn || !isShell) return

	try {
		const newsLetters = await getPendingNewsLetters(getNewsLetterRoute(route))
		if (request === requestSequence) queue.value = newsLetters
	} catch (error) {
		hasFailed = true
		notifyError(error)
	}
}

async function acknowledge() {
	const newsLetter = active.value
	acknowledging.value = true
	try {
		await acknowledgeNewsLetter(newsLetter.name, getNewsLetterRoute(route))
		if (active.value?.name === newsLetter.name) queue.value.shift()
	} catch (error) {
		notifyError(error)
	} finally {
		acknowledging.value = false
	}
}

/** Only a change of the targeted page asks again: list tabs, filters and pages change the query, not the page. */
watch([() => getNewsLetterRoute(route), () => session.isLoggedIn, () => boot.hasNewsLetters], refresh, { immediate: true })

/** A saved news letter, or a reconnect that may have missed one, turns the page checks back on (Socket.IO only). */
let socket = null
let hasConnected = false
const checkAgain = () => {
	if (!boot.hasNewsLetters) boot.hasNewsLetters = true
	else if (!queue.value.length) refresh()
}
const onConnect = () => {
	if (hasConnected) checkAgain()
	hasConnected = true
}
watch(
	() => session.isLoggedIn,
	(isLoggedIn) => {
		stopListening()
		if (!isLoggedIn || !boot.socket) return
		socket = acquireSocket(boot.socket)
		hasConnected = socket.connected
		socket.on("connect", onConnect)
		socket.on(UPDATE_EVENT, checkAgain)
	},
	{ immediate: true },
)

function stopListening() {
	if (!socket) return
	socket.off("connect", onConnect)
	socket.off(UPDATE_EVENT, checkAgain)
	releaseSocket()
	socket = null
}

onBeforeUnmount(stopListening)
</script>

<template>
	<Dialog :open="Boolean(active)" :title="active?.title || 'News Letter'" size="lg" persistent aria-label="News Letter">
		<!-- Fusion's news letter body: decoded, then sanitized with DOMPurify. -->
		<div
			class="text-sm leading-relaxed break-words text-ink-gray-8 [&_a]:text-accent [&_a]:underline [&_img]:h-auto [&_img]:max-w-full"
			data-news-letter-description
			v-html="description"
		/>
		<template #footer>
			<Button variant="solid" :loading="acknowledging" :disabled="acknowledging" @click="acknowledge">Okay</Button>
		</template>
	</Dialog>
</template>
