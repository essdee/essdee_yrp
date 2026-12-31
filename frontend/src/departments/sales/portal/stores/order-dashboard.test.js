import { afterEach, expect, it, vi } from "vitest"
import { createPinia } from "pinia"
import { useOrderDashboardStore } from "./order-dashboard"

afterEach(() => vi.useRealTimers())
it("retains dashboard filters across remounts and resets them in a new page session", () => {
	vi.useFakeTimers().setSystemTime(new Date(2026, 9, 20, 12))
	const pinia = createPinia()
	const filters = { dates: ["2024-04-01", "2024-04-30"], customer: "GAYATRI HOSIERY", include_scheme_items: "1" }
	useOrderDashboardStore(pinia).setFilters(filters)
	expect(useOrderDashboardStore(pinia).filters).toEqual(filters)
	expect(useOrderDashboardStore(createPinia()).filters).toEqual({ dates: ["2026-10-13", "2026-10-20"] })
})
it("resets both endpoints while retaining the party when one date is cleared", () => {
	vi.useFakeTimers().setSystemTime(new Date(2026, 9, 20, 12))
	const store = useOrderDashboardStore(createPinia())
	store.setFilters({ dates: ["", "2024-04-30"], customer: "GAYATRI HOSIERY" })
	expect(store.filters).toEqual({ dates: ["2026-10-13", "2026-10-20"], customer: "GAYATRI HOSIERY" })
})
