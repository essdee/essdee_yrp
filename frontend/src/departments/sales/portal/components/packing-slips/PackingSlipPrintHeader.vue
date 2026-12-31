<script setup>
import { computed, useTemplateRef, watchEffect } from "vue"
import Icon from "@/components/ui/Icon.vue"
import { getLetterHead, getReferenceRows } from "./detail"
import { formatNumber } from "@/components/list/format"

const props = defineProps({
 detail: { type: Object, required: true },
 title: { type: String, default: "Packing Slip" },
 letterHead: { type: String, default: "" },
})
const rows = computed(() => getReferenceRows(props.detail))
const showPoints = computed(() => ["Dispatched", "Delivered"].includes(props.detail.status) && Number(props.detail.points))
const configuredHeader = useTemplateRef("configuredHeader")
watchEffect(() => {
 const host = configuredHeader.value
 if (!host) return
 // Isolate configured styles from the portal while preserving the Letter Head layout.
 const root = host.shadowRoot || host.attachShadow({ mode: "open" })
 root.innerHTML = '<style>:host{display:block}table{width:100%;border-collapse:collapse}img{max-width:100%;height:auto}</style>' + getLetterHead(props.letterHead)
})
</script>

<template>
 <div class="packing-document-header">
  <div v-if="letterHead" ref="configuredHeader" class="packing-configured-header" data-letter-head />
  <section class="packing-document-summary" :aria-label="`${title} summary`" data-document-header>
   <div class="packing-document-heading">
    <div class="packing-document-title-line min-w-0">
     <h3 class="packing-document-title">{{ title }}</h3>
     <span v-if="detail.order_type" class="packing-document-subtitle">({{ detail.order_type }})</span>
    </div>
    <div class="packing-document-flags">
     <span v-if="detail.radio" class="packing-document-radio" data-radio>{{ detail.radio }}</span>
     <span v-if="showPoints" class="packing-document-points" data-points>Points {{ formatNumber(detail.points) }}</span>
     <span v-if="detail.is_cancelled" class="packing-document-cancelled">Cancelled</span>
    </div>
   </div>
   <div class="packing-print-meta">
    <div class="packing-print-address">
     <div class="packing-print-address-heading"><Icon name="mapPin" :size="14" /><span>Deliver To</span></div>
     <span class="packing-print-address-value" data-deliver-to>{{ detail.deliver_to || "--" }}</span>
    </div>
    <dl class="packing-print-reference">
     <div v-for="row in rows" :key="row.label" class="packing-print-reference-row">
      <dt>{{ row.label }}:</dt>
      <dd :class="{ 'line-through text-ink-red-4': detail.is_cancelled }">{{ row.value }}</dd>
     </div>
    </dl>
   </div>
  </section>
 </div>
</template>

<style scoped>
.packing-configured-header {
  width: 100%;
  overflow: hidden;
  padding: 0.75rem 1rem 0;
  background: var(--surface-white);
  color: var(--ink-gray-9);
}

.packing-configured-header-table {
  width: 100% !important;
  max-width: 100%;
  border-collapse: collapse;
}

.packing-configured-header :deep(img) {
  max-width: 100%;
  height: auto;
}

.packing-document-summary {
  width: 100%;
  padding: 0.625rem 1rem 0.75rem;
  color: var(--ink-gray-9);
  background: var(--surface-white);
  border-bottom: 1px solid var(--outline-gray-2);
  font-family: inherit;
  user-select: text;
  -webkit-user-select: text;
}

.packing-document-heading {
  position: relative;
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 1.5rem;
  margin-bottom: 0.5rem;
}

.packing-document-title-line {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.25rem;
}

.packing-document-title {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 600;
  line-height: 1.25rem;
  letter-spacing: -0.01em;
}

.packing-document-subtitle {
  margin: 0;
  color: var(--ink-gray-5);
  font-size: 0.75rem;
  line-height: 1rem;
}

.packing-document-cancelled {
  padding: 0.25rem 0.5rem;
  border-radius: 9999px;
  color: var(--color-danger, #dc2626);
  background: color-mix(in srgb, var(--color-danger, #dc2626) 10%, transparent);
  font-size: 0.6875rem;
  font-weight: 600;
}

.packing-document-flags {
  position: absolute;
  right: 0;
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.packing-document-radio,
.packing-document-points {
  padding: 0.2rem 0.45rem;
  border: 1px solid var(--outline-gray-2);
  border-radius: 0.375rem;
  background: var(--surface-gray-2);
  color: var(--ink-gray-9);
  font-size: 0.6875rem;
  font-weight: 600;
}

.packing-print-meta {
  display: grid;
  grid-template-columns: minmax(0, 1.1fr) minmax(19rem, 0.9fr);
  gap: 1.25rem;
  font-size: 0.8125rem;
  line-height: 1.4;
}

.packing-print-address,
.packing-print-reference {
  min-width: 0;
  margin: 0;
  padding: 0.25rem 0.75rem;
}

.packing-print-address-heading {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  margin-bottom: 0.35rem;
  color: var(--ink-gray-5);
  font-size: 0.6875rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
}

.packing-print-address-value {
  display: block;
  white-space: pre-line;
  color: var(--ink-gray-9);
  font-size: 0.8125rem;
  font-weight: 500;
  line-height: 1.55;
}

.packing-print-reference-row {
  display: grid;
  grid-template-columns: minmax(7.5rem, 0.8fr) minmax(0, 1.2fr);
  gap: 0.625rem;
  padding: 0.2rem 0;
}

.packing-print-reference-row dt {
  text-align: right;
  color: var(--ink-gray-5);
  font-size: 0.75rem;
  font-weight: 500;
}

.packing-print-reference-row dd {
  min-width: 0;
  margin: 0;
  color: var(--ink-gray-9);
  font-size: 0.8125rem;
  font-weight: 600;
}

@media (max-width: 640px) {
  .packing-document-summary {
    padding: 0.75rem;
  }

  .packing-print-meta {
    grid-template-columns: 1fr;
    gap: 0.5rem;
  }

  .packing-document-heading {
    align-items: flex-start;
    flex-direction: column;
  }

  .packing-document-title-line {
    width: 100%;
  }

  .packing-document-flags {
    position: static;
    align-self: center;
  }

  .packing-print-reference-row {
    grid-template-columns: minmax(7rem, 0.75fr) minmax(0, 1.25fr);
  }

  .packing-print-reference-row dt {
    text-align: right;
  }
}

@media print {
  .packing-document-summary {
    display: none !important;
  }

  .packing-configured-header {
    padding: 0 !important;
    overflow: visible;
  }
}
</style>
