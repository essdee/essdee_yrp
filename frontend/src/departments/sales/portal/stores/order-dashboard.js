import { defineStore } from "pinia"
import { normalizeDashboardFilters } from "@/config/reports/order-dashboard"

/** Fusion keeps dashboard filters across tab changes, but resets them on a full page reload. */
export const useOrderDashboardStore = defineStore("order-dashboard", {
	state: () => ({ filters: normalizeDashboardFilters({}) }),
	actions: {
		setFilters(filters) {
			this.filters = normalizeDashboardFilters(filters)
		},
	},
})
