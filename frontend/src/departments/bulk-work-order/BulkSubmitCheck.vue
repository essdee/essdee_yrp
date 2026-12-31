<template>
	<section class="bulk-check" :class="{ 'bulk-check--passed': !problems.length }" role="alert">
		<header>
			<i :class="problems.length ? 'pi pi-exclamation-triangle' : 'pi pi-check-circle'" aria-hidden="true" />
			<strong>{{ problems.length ? `${problems.length} problem${problems.length === 1 ? "" : "s"} stop this submit` : "All checks passed" }}</strong>
			<span>{{ problems.length ? "Fix them all, then submit again." : "Every lot is calculated and costed. Stock is checked on submit." }}</span>
			<Button v-if="!problems.length" label="Submit" icon="pi pi-check" :disabled="busy" @click="emit('submit')" />
		</header>
		<ul v-if="problems.length">
			<li v-for="(problem, index) in problems" :key="index">
				<span class="bulk-check__kind">{{ problem.kind }}</span>
				<span><b>{{ problem.row.lot }}</b> {{ problem.text }}</span>
				<Button v-if="problem.action" :label="problem.label" severity="secondary" outlined size="small" :disabled="busy" @click="emit('fix', problem)" />
				<DocumentStatusBadge v-else label="Waiting" tone="warning" />
			</li>
		</ul>
	</section>
</template>

<script setup>
import Button from "primevue/button"

import DocumentStatusBadge from "../../components/documents/DocumentStatusBadge.vue"

defineProps({
	problems: { type: Array, default: () => [] },
	busy: { type: Boolean, default: false },
})
const emit = defineEmits(["fix", "submit"])
</script>

<style scoped>
.bulk-check { display: grid; gap: 10px; padding: 14px 16px; border: 1px solid color-mix(in srgb, var(--erp-danger) 40%, var(--erp-surface)); border-radius: var(--erp-panel-radius); background: color-mix(in srgb, var(--erp-danger-soft) 55%, var(--erp-surface)); }
.bulk-check--passed { border-color: color-mix(in srgb, var(--erp-success) 35%, var(--erp-surface)); background: var(--erp-success-soft); }
.bulk-check header { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 12px; }
.bulk-check header i { color: var(--erp-danger); }
.bulk-check--passed header i { color: var(--erp-success-text); }
.bulk-check header span { flex: 1 1 200px; color: var(--erp-text-secondary); font-size: var(--erp-font-size-caption); }
.bulk-check ul { display: grid; gap: 6px; margin: 0; padding: 0; list-style: none; }
.bulk-check li { display: grid; grid-template-columns: 130px minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 8px 10px; border-radius: var(--erp-control-radius); background: var(--erp-surface); font-size: var(--erp-font-size-caption); }
.bulk-check__kind { color: var(--erp-danger); font-size: var(--erp-font-size-min); font-weight: var(--erp-font-weight-semibold); letter-spacing: .04em; text-transform: uppercase; }
@media (max-width: 620px) { .bulk-check li { grid-template-columns: 1fr; gap: 6px; } }
</style>
