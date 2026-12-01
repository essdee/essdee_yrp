"""/web Planning Leave Allocation API: one Work Station's leave days."""

import frappe

from essdee_yrp.leave_allocation.holidays import (
	HOLIDAY_FIELDS,
	WORK_STATION,
	get_default_holiday_list,
	get_default_holidays,
	reschedule_work_station,
	set_holidays,
)


@frappe.whitelist()
def get_work_station_holidays(work_station: str) -> dict:
	"""Saved leave days, or the default Holiday List's days until the first save."""
	doc = frappe.get_doc(WORK_STATION, work_station)
	doc.check_permission("read")
	return get_view(doc)


@frappe.whitelist(methods=["POST"])
def save_work_station_holidays(work_station: str, holidays: list | str) -> dict:
	"""Replace the leave days and reschedule every allocation that uses them."""
	doc = frappe.get_doc(WORK_STATION, work_station)
	doc.check_permission("write")
	set_holidays(doc, frappe.parse_json(holidays) if isinstance(holidays, str) else holidays)
	return {**get_view(doc), "rescheduled": reschedule_work_station(work_station)}


@frappe.whitelist(methods=["POST"])
def reset_work_station_holidays(work_station: str) -> dict:
	"""Replace the leave days with the default Holiday List's days."""
	return save_work_station_holidays(work_station, get_default_holidays(work_station))


def get_view(doc) -> dict:
	holidays = (
		[{field: row.get(field) for field in HOLIDAY_FIELDS} for row in doc.holidays]
		if doc.has_custom_holidays
		else get_default_holidays(doc.name)
	)
	return {
		"work_station": doc.name,
		"action": doc.get("action"),
		"holiday_list": get_default_holiday_list(doc.name),
		"has_custom_holidays": bool(doc.has_custom_holidays),
		"can_write": bool(doc.has_permission("write")),
		"holidays": holidays,
	}
