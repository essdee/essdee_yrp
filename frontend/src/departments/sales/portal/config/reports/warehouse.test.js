import { beforeEach, describe, expect, it } from "vitest"
import { createPinia, setActivePinia } from "pinia"
import { useBootStore } from "@/stores/boot"
import { canAccessItem } from "@/permissions"
import { parseFilters } from "@/components/list/filters"
import { itemwisePendingReport } from "./itemwise-pending"
import { stockBalanceReport } from "./stock"

describe.each([itemwisePendingReport, stockBalanceReport])("$key warehouse scope", (report) => {
	beforeEach(() => setActivePinia(createPinia()))
	it("hides warehouses from non-internal users even with stock read permission", () => {
		useBootStore().permissions = { "YRP Bin": { read: true } }
		expect(report.filters.filter(canAccessItem).some((filter) => filter.fieldname === "warehouse")).toBe(false)
	})
	it("shows and prefills the configured default for internal users", () => {
		Object.assign(useBootStore(), { isInternal: true, defaultStockWarehouse: "Local B" })
		expect(report.filters.filter(canAccessItem).some((filter) => filter.fieldname === "warehouse")).toBe(true)
		expect(parseFilters(report.filters, {}).warehouse).toEqual(["Local B"])
		expect(parseFilters(report.filters, { warehouse: "Local A" }).warehouse).toEqual(["Local A"])
	})
})
