<script setup>
import { ref, watch, onUnmounted } from "vue"
import * as api from "@/api/return-goods"
import Dialog from "@/components/ui/Dialog.vue"
import Button from "@/components/ui/Button.vue"
import Input from "@/components/ui/Input.vue"
import LinkInput from "@/components/ui/LinkInput.vue"
import Select from "@/components/ui/Select.vue"
import Textarea from "@/components/ui/Textarea.vue"
import { formatNumber, formatCurrency } from "@/components/list/format"
import { useBootStore } from "@/stores/boot"
import { acquireSocket, releaseSocket } from "@/realtime/socket"

const props = defineProps({ open: Boolean, name: String, readonly: Boolean })
const emit = defineEmits(["update:open"])
const pages = ref([])
const report = ref(null)
const invoiceUom = ref("Boxes")
const selectedPage = ref(0)
const busy = ref(false)
const error = ref("")
const boot = useBootStore()
let socket
let generation = 0
async function run(fn) {
	busy.value = true
	error.value = ""
	try { await fn() } catch (failure) { error.value = failure.message || "Unable to complete invoice verification" }
	finally { busy.value = false }
}
async function load() {
	const current = ++generation
	const [scans, verification] = await Promise.all([api.getScanPages(props.name), api.getInvoiceVerification(props.name)])
	if (current !== generation || !props.open) return
	pages.value = scans.pages
	report.value = verification
	invoiceUom.value = verification.invoice_uom || "Boxes"
}
async function upload(event) {
	const files = Array.from(event.target.files || [])
	await run(async () => {
		for (const file of files) {
			const content = await new Promise((resolve, reject) => {
				const reader = new FileReader()
				reader.onload = () => resolve(String(reader.result).split(",")[1])
				reader.onerror = () => reject(new Error("Unable to read page"))
				reader.readAsDataURL(file)
			})
			const result = await api.uploadScanPage(props.name, file.name, content)
			pages.value = result.pages
		}
	})
	event.target.value = ""
}
function refresh(payload) { if (props.open && (!payload?.name || payload.name === props.name)) run(load) }
async function start() {
	await run(async () => { await api.startInvoiceVerification(props.name, invoiceUom.value); await load() })
}
async function compare() {
	await run(async () => {
		const comments = Object.fromEntries((report.value.items || []).map(item => [item.item_variant, item.comment]))
		const result = await api.recomputeInvoiceVerification(props.name, report.value.lines, invoiceUom.value)
		for (const item of result.items) item.comment = comments[item.item_variant] || ""
		report.value = result
	})
}
async function save() {
	await run(async () => { report.value = await api.saveInvoiceVerification(props.name, report.value.lines, report.value.items, invoiceUom.value) })
}
async function download(format) {
	await run(async () => {
		const file = await api.exportInvoiceVerification(props.name, format)
		const bytes = Uint8Array.from(atob(file.content_base64), char => char.charCodeAt(0))
		const url = URL.createObjectURL(new Blob([bytes], { type: file.mimetype }))
		const a = Object.assign(document.createElement("a"), { href: url, download: file.filename })
		a.click()
		URL.revokeObjectURL(url)
	})
}
function disconnect() {
	if (!socket) return
	socket.off("partner_return_invoice", refresh)
	socket.off("connect", refresh)
	releaseSocket()
	socket = null
}
watch(() => [props.open, props.name], () => {
	generation++
	disconnect()
	if (!props.open || !props.name) return
	report.value = null
	pages.value = []
	run(load)
	if (boot.socket?.site) {
		socket = acquireSocket(boot.socket)
		socket.on("partner_return_invoice", refresh)
		socket.on("connect", refresh)
	}
}, { immediate: true })
onUnmounted(() => { generation++; disconnect() })
</script>

<template>
	<Dialog :open="open" title="Customer Invoice Verification" size="full" @update:open="emit('update:open', $event)">
		<p v-if="error" role="alert" class="mb-3 text-ink-red-4">{{ error }}</p>
		<div class="flex flex-wrap items-end gap-3 mb-4">
			<label v-if="!readonly" class="text-sm">Upload scanned invoice pages<input type="file" multiple accept="image/png,image/jpeg,image/webp" :disabled="busy" class="block mt-1" @change="upload" /></label>
			<Select v-model="invoiceUom" label="Customer Invoice UOM" :options="['Boxes', 'Pieces', 'Units']" :disabled="readonly || busy" />
			<Button v-if="!readonly" :disabled="busy || !pages.length || report?.status === 'Extracting'" @click="start">{{ report?.status === 'Extracting' ? 'Extracting…' : 'Extract & Match' }}</Button>
			<Button :disabled="busy" @click="run(load)">Refresh</Button>
		</div>
		<div v-if="pages.length" class="mb-4 flex gap-3">
			<div class="flex flex-col gap-2"><button v-for="(page, index) in pages" :key="page.name" class="rounded border p-2" :aria-pressed="selectedPage === index" @click="selectedPage = index">Page {{ index + 1 }}</button></div>
			<a :href="pages[selectedPage]?.attachment" target="_blank" rel="noopener" class="flex-1"><img :src="pages[selectedPage]?.attachment" alt="Scanned customer invoice page" class="max-h-[50vh] mx-auto object-contain" /></a>
		</div>
		<template v-if="report">
			<p v-if="report.error" role="alert" class="text-ink-red-4">{{ report.error }}</p>
			<p v-if="report.status === 'Extracting'" role="status">Extracting invoice lines. This screen updates when extraction finishes.</p>
			<div v-if="report.lines?.length" class="overflow-x-auto">
				<h3 class="font-semibold mb-2">Invoice Lines</h3>
				<table class="w-full text-sm border-collapse"><thead><tr><th>Description</th><th>Matched Item</th><th>Qty</th><th>UOM</th><th>Rate</th><th>Match</th></tr></thead>
					<tbody><tr v-for="(line, index) in report.lines" :key="index"><td class="border p-2">{{ line.description }}</td><td class="border p-2 min-w-64"><LinkInput v-model="line.item_variant" doctype="Item" :disabled="readonly" /></td><td class="border p-2"><Input v-model="line.qty" type="number" :disabled="readonly" /></td><td class="border p-2"><Input v-model="line.uom" :disabled="readonly" /></td><td class="border p-2"><Input v-model="line.rate" type="number" :disabled="readonly" /></td><td class="border p-2">{{ line.match_method }} {{ formatNumber((line.match_confidence || 0) * 100) }}%</td></tr></tbody>
				</table>
			</div>
			<div v-if="report.items?.length" class="overflow-x-auto mt-4">
				<h3 class="font-semibold mb-2">Verification (Before Tax)</h3>
				<p v-if="report.unmatched?.length" role="alert">{{ report.unmatched.length }} invoice lines need an item match.</p>
				<table class="w-full text-sm border-collapse"><thead><tr><th>Item</th><th>Received</th><th>Billed</th><th>Our Rate</th><th>Billed Rate</th><th>Difference</th><th>Status</th><th>Comments</th></tr></thead>
					<tbody><tr v-for="item in report.items" :key="item.item_variant"><td class="border p-2">{{ item.item_variant }}</td><td class="border p-2">{{ formatNumber(item.our_boxes) }}</td><td class="border p-2">{{ formatNumber(item.billed_boxes) }}</td><td class="border p-2">{{ formatCurrency(item.our_rate) }}</td><td class="border p-2">{{ formatCurrency(item.billed_rate) }}</td><td class="border p-2">{{ formatCurrency(item.amount_diff) }}</td><td class="border p-2">{{ item.status_flags?.join(', ') }}</td><td class="border p-2"><Textarea v-model="item.comment" :disabled="readonly" /></td></tr></tbody>
				</table>
				<p class="text-right font-semibold mt-3">Received: {{ formatCurrency(report.total_our_amount) }} · Billed: {{ formatCurrency(report.total_billed_amount) }} · Difference: {{ formatCurrency(report.total_amount_diff) }}</p>
			</div>
		</template>
		<template #footer>
			<Button v-if="report?.status === 'Verified'" :disabled="busy" @click="download('pdf')">Download PDF</Button>
			<Button v-if="report?.status === 'Verified'" :disabled="busy" @click="download('xlsx')">Download Excel</Button>
			<Button v-if="!readonly && report?.lines?.length" :disabled="busy" @click="compare">Recompute</Button>
			<Button v-if="!readonly && report?.lines?.length" variant="solid" :loading="busy" @click="save">Save Verification</Button>
			<Button @click="emit('update:open', false)">Close</Button>
		</template>
	</Dialog>
</template>
