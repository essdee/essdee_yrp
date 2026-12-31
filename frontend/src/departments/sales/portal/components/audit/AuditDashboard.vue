<script setup>
import { canAccessItem } from "@/permissions"
import InventoryAuditDashboard from "./InventoryAuditDashboard.vue"
import ProcessAuditDashboard from "./ProcessAuditDashboard.vue"

/** Audit > Dashboard: the Inventory audit dashboard (its own roles) then the IAD Action Taken Dashboard (whoever
 * reads process audits: the server scopes it to the user's departments unless they see all). */
const showInventory = canAccessItem({ access: { policy: "components.auditDashboard.view" } })
const showProcess = canAccessItem({ access: { doctype: "EYP Process Audit", ptype: "read" } })
</script>

<template>
	<div class="flex flex-col overflow-y-auto" data-audit-dashboard-tab>
		<section v-if="showInventory" data-audit-dashboard-inventory>
			<h2 class="px-3 pt-3 text-base font-semibold text-ink-gray-9 sm:px-5 sm:pt-5">Inventory Audit Dashboard</h2>
			<InventoryAuditDashboard class="overflow-visible" />
		</section>
		<ProcessAuditDashboard v-if="showProcess" class="p-3 sm:p-5" />
	</div>
</template>
