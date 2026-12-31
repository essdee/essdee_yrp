<script setup>
import { computed, ref, watch } from "vue"
import { formatDatetime } from "@/components/list/format"
import Button from "@/components/ui/Button.vue"
import Icon from "@/components/ui/Icon.vue"
import { addDocumentComment } from "@/api/common"
import { normalizeTimeline } from "./timeline"

const PAGE = 30

const props = defineProps({
	doc: { type: Object, required: true },
	docinfo: { type: Object, default: () => ({}) },
	loading: Boolean,
})

const emit = defineEmits(["refresh"])
const comment = ref("")
const submitting = ref(false)
watch(() => [props.doc.doctype, props.doc.name], () => { comment.value = "" })
async function submitComment() {
	if (!props.docinfo.can_comment || !comment.value.trim() || submitting.value) return
	submitting.value = true
	try {
		await addDocumentComment(props.docinfo.doctype || props.doc.doctype, props.docinfo.name || props.doc.name, comment.value.trim())
		comment.value = ""
		emit("refresh")
	} catch { /* The API displays its error and preserves the draft. */ }
	finally { submitting.value = false }
}

const visibleCount = ref(PAGE)
const items = computed(() => normalizeTimeline(props.docinfo, props.doc))
const visible = computed(() => items.value.slice(0, visibleCount.value))
const remaining = computed(() => Math.min(PAGE, items.value.length - visibleCount.value))

watch(
	() => props.doc.modified,
	() => (visibleCount.value = PAGE),
)

/** Fusion's marker icon per item type and its tone: workflow green, comments accent, files and assignments blue. */
const icons = {
	assignment: "userCheck",
	"assignment-current": "userCheck",
	attachment: "paperclip",
	automation: "bot",
	comment: "message",
	communication: "atSign",
	created: "circleCheck",
	custom: "activity",
	file: "file",
	info: "activity",
	like: "heart",
	milestone: "circleCheck",
	share: "share",
	view: "eye",
	version: "commit",
	workflow: "commit",
}
const tones = {
	success: "bg-surface-green-1 text-ink-green-3",
	accent: "bg-accent-soft text-accent",
	info: "bg-surface-blue-1 text-ink-blue-3",
	neutral: "bg-surface-gray-2 text-ink-gray-6",
}
const toneTypes = { workflow: "success", milestone: "success", comment: "accent", communication: "accent", attachment: "info", file: "info", assignment: "info", "assignment-current": "info" }
const getMarker = (item) => [icons[item.type] ?? "clock", tones[toneTypes[item.type] ?? "neutral"]]
</script>

<template>
	<section class="rounded-lg border border-outline-gray-2 bg-surface-white" data-document-timeline>
		<header class="flex items-center justify-between gap-3 border-b border-outline-gray-1 px-4 py-3">
			<div class="flex flex-col">
				<h3 class="text-base font-semibold text-ink-gray-9">Activity</h3>
				<p class="text-xs text-ink-gray-5">{{ items.length }} tracked event{{ items.length === 1 ? "" : "s" }}</p>
			</div>
			<Button variant="outline" :loading="loading" aria-label="Refresh activity" @click="$emit('refresh')">
				<Icon v-if="!loading" name="refresh" :size="14" />
				Refresh
			</Button>
		</header>
		<div class="px-4 py-3">
			<form v-if="docinfo.can_comment" class="mb-4 flex flex-col gap-2" @submit.prevent="submitComment">
				<textarea v-model="comment" :disabled="submitting" rows="2" maxlength="4000" aria-label="Activity comment" placeholder="Add a comment to this document…" class="w-full rounded-md border border-outline-gray-2 bg-surface-white p-2 text-sm focus-visible:outline-accent" @keydown.ctrl.enter.prevent="submitComment" @keydown.meta.enter.prevent="submitComment" />
				<Button type="submit" variant="solid" class="self-end" :loading="submitting" :disabled="!comment.trim()">Add Comment</Button>
			</form>
			<p v-if="!items.length" class="flex items-center gap-2 py-4 text-sm text-ink-gray-5">
				<Icon name="activity" :size="18" />
				No activity has been recorded yet.
			</p>
			<ol v-else class="relative flex flex-col before:absolute before:top-3 before:bottom-3 before:left-3 before:w-px before:bg-outline-gray-2">
				<li v-for="item in visible" :key="item.key" class="relative grid grid-cols-[1.5rem_minmax(0,1fr)] gap-3 pb-3.5">
					<span
						class="z-10 flex size-6 items-center justify-center rounded-full border border-outline-gray-2"
						:class="getMarker(item)[1]"
					>
						<Icon :name="getMarker(item)[0]" :size="13" />
					</span>
					<div class="min-w-0 pt-0.5">
						<p class="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
							<span class="text-sm font-medium text-ink-gray-9">{{ item.title }}</span>
							<span v-if="item.actor" class="text-xs text-ink-gray-5">{{ item.actor }}</span>
							<span v-if="item.timestamp" class="text-xs text-ink-gray-5">{{ formatDatetime(item.timestamp) }}</span>
						</p>
						<p v-if="item.content" class="mt-1 text-sm break-words whitespace-pre-wrap text-ink-gray-7">{{ item.content }}</p>
						<ul v-if="item.changes.length" class="mt-1.5 flex flex-col gap-1">
							<li
								v-for="change in item.changes"
								:key="change.fieldname"
								class="flex flex-wrap items-baseline gap-x-1.5 text-sm"
							>
								<span class="font-medium text-ink-gray-8">{{ change.label }}:</span>
								<span class="text-ink-gray-5 line-through">{{ change.before }}</span>
								<span class="text-ink-gray-5" aria-hidden="true">→</span>
								<span class="text-ink-gray-9">{{ change.after }}</span>
							</li>
						</ul>
						<a v-if="item.url" :href="item.url" target="_blank" rel="noopener" class="mt-1 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline">
							<Icon name="paperclip" :size="12" />
							Open attachment
						</a>
					</div>
				</li>
			</ol>
			<Button v-if="remaining > 0" variant="outline" @click="visibleCount += PAGE">Show {{ remaining }} more</Button>
		</div>
	</section>
</template>
