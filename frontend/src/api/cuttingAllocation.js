import { callMethod } from "./frappe.js"

/** Save cutting inputs of one T&A; the reply's `rows` carry every rescheduled T&A of the affected cutting types. */
export function saveCuttingAllocation(timeAndAction, values) {
	return callMethod("essdee_yrp.cutting_allocation.web.save_cutting_allocation", {
		time_and_action: timeAndAction, values: JSON.stringify(values),
	})
}
