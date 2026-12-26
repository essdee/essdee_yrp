<script setup>
import { computed } from "vue"
import Button from "@/components/ui/Button.vue"
import Dialog from "@/components/ui/Dialog.vue"
import Icon from "@/components/ui/Icon.vue"
import { flattenSuggestions } from "./transport"

/** Fusion TransportSuggestionsDialog: every suggested, acknowledgement and blocked transport, each choosable. */
const props = defineProps({ suggestions: { type: Object, default: () => ({}) } })
const emit = defineEmits(["choose"])
const open = defineModel("open", { type: Boolean, default: false })
const rows = computed(() => flattenSuggestions(props.suggestions))

function choose(value) {
	emit("choose", value)
	open.value = false
}
</script>

<template>
	<Dialog v-model:open="open" title="Transport Suggestions" size="form">
		<div class="grid gap-3">
			<p class="text-sm font-semibold text-ink-gray-9">Suggested Options Are:</p>
			<div v-if="rows.length" class="grid gap-2">
				<div
					v-for="(suggestion, index) in rows"
					:key="`${suggestion.category}-${suggestion.value}-${index}`"
					class="flex items-center justify-between gap-3 rounded-lg border border-outline-gray-2 p-3"
					:data-transport-category="suggestion.category"
				>
					<div class="min-w-0">
						<p class="text-sm font-semibold break-words text-ink-gray-9">
							{{ suggestion.value }}
							<Icon v-if="suggestion.very_important === true" name="star" :size="15" class="inline-block fill-current text-ink-green-3" aria-label="Priority transport" />
						</p>
						<p v-if="suggestion.sub_head" class="mt-0.5 text-xs text-ink-gray-5">{{ suggestion.sub_head }}</p>
					</div>
					<Button variant="solid" class="flex-none" @click="choose(suggestion.value)">Choose</Button>
				</div>
			</div>
			<div v-else class="grid min-h-40 place-items-center text-center text-ink-gray-5">
				<div>
					<Icon name="inbox" :size="40" class="mx-auto mb-2" />
					<p class="text-sm">Nothing To Display</p>
				</div>
			</div>
		</div>
	</Dialog>
</template>
