import { callMethod } from "./frappe.js"

/** Leave days of one Work Station: saved ones, or its default Holiday List's days until the first save. */
export function getWorkStationHolidays(workStation) {
	return callMethod("essdee_yrp.leave_allocation.web.get_work_station_holidays", { work_station: workStation })
}

export function saveWorkStationHolidays(workStation, holidays) {
	return callMethod("essdee_yrp.leave_allocation.web.save_work_station_holidays", {
		work_station: workStation, holidays: JSON.stringify(holidays),
	})
}

export function resetWorkStationHolidays(workStation) {
	return callMethod("essdee_yrp.leave_allocation.web.reset_work_station_holidays", { work_station: workStation })
}
