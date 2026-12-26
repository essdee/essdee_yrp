<script setup>
import { computed } from "vue"
import { formatDatetime } from "@/components/list/format"
import Icon from "@/components/ui/Icon.vue"
import { useNow } from "@/composables/useNow"
import { getGeneratedText } from "./view"

/** When the report's data was generated, relative to now; the exact time on hover. */
const props = defineProps({ at: { type: String, required: true } })
const now = useNow()
const text = computed(() => getGeneratedText(props.at, now.value))
</script>

<template>
	<span class="inline-flex shrink-0 items-center gap-1 text-[11px] text-ink-gray-5" :title="formatDatetime(at)" data-report-generated>
		<Icon name="clock" :size="11" />
		<time :datetime="at.replace(' ', 'T')">{{ text }}</time>
	</span>
</template>
