"""Cutting Allocation on the T&A: per cutting type, T&As in priority order share one cutting queue."""

import frappe
from frappe import _
from frappe.utils import flt, getdate

from essdee_yrp.cutting_allocation.schedule import CuttingRow, schedule_cutting_rows
from essdee_yrp.leave_allocation.holidays import CUTTING_WORK_STATION_FIELDS, get_work_station_calendar
from essdee_yrp.time_and_action.holidays import get_company_holidays, get_holiday_calendar

TIME_AND_ACTION = "SD YRP Time and Action"
SETTINGS = "SD YRP T and A Settings"
CUTTING_TYPES = ("Machine", "Manual")
INPUT_FIELDS = (
	"cutting_type",
	"cutting_priority",
	"cutting_target",
	"cutting_allocation_qty",
	"fixed_cutting_start_date",
)
NUMBER_FIELDS = ("cutting_priority", "cutting_target", "cutting_allocation_qty")
SNAPSHOT_FIELDS = (
	"cutting_duration",
	"planned_cutting_start_date",
	"planned_cutting_end_date",
	"planned_cutting_dispatch_date",
)
CUTTING_FIELDS = (*INPUT_FIELDS, *SNAPSHOT_FIELDS)


def get_cutting_calendar(cutting_type: str):
	"""The cutting type's Work Station leave days, else the Cutting Holiday List, else the Company's."""
	work_station = frappe.db.get_single_value(SETTINGS, CUTTING_WORK_STATION_FIELDS[cutting_type])
	if work_station:
		return get_work_station_calendar(work_station)
	holiday_list = frappe.db.get_single_value(SETTINGS, "cutting_holiday_list")
	return get_holiday_calendar(holiday_list) if holiday_list else get_company_holidays()


def to_cutting_row(row) -> CuttingRow:
	"""Blank Allocation Qty is the T&A Qty (the sheet's Qty = Planned QTY)."""
	return CuttingRow(flt(row.cutting_allocation_qty) or flt(row.qty), flt(row.cutting_target))


def get_queue_start(queued):
	"""The queue's typed start: the first row's, else the earliest left on a later row (the first row was re-prioritised)."""
	if queued and queued[0].fixed_cutting_start_date:
		return getdate(queued[0].fixed_cutting_start_date)
	starts = [getdate(row.fixed_cutting_start_date) for row in queued if row.fixed_cutting_start_date]
	return min(starts) if starts else None


def keep_start_on_first_row(rows, first_name, start):
	"""Only the queue's first row holds `fixed_cutting_start_date`; every other row of the type is cleared."""
	for row in rows:
		row.is_cutting_start = row.name == first_name
		value = start if row.is_cutting_start else None
		if (getdate(row.fixed_cutting_start_date) if row.fixed_cutting_start_date else None) != value:
			frappe.db.set_value(
				TIME_AND_ACTION, row.name, "fixed_cutting_start_date", value, update_modified=False
			)
			row.fixed_cutting_start_date = value


def schedule_cutting_type(cutting_type: str) -> list[dict]:
	"""Recompute and store every T&A of one cutting type; the single owner of the cutting dates.
	Only the first queued T&A carries a typed start, the rest chain. Priority 0 or blank stays out of the queue and gets only a duration."""
	rows = frappe.get_all(
		TIME_AND_ACTION,
		filters={"cutting_type": cutting_type},
		fields=["name", "qty", *CUTTING_FIELDS],
		order_by="cutting_priority asc, name asc",
	)
	queued = [row for row in rows if flt(row.cutting_priority) > 0]
	start = get_queue_start(queued)
	keep_start_on_first_row(rows, queued[0].name if queued else None, start)
	calendar = get_cutting_calendar(cutting_type)
	results = dict(
		zip(
			[row.name for row in queued],
			schedule_cutting_rows([to_cutting_row(row) for row in queued], start, calendar),
			strict=True,
		)
	)
	for row in rows:
		result = results.get(row.name) or schedule_cutting_rows([to_cutting_row(row)], None, calendar)[0]
		store_snapshot(row, result.duration, result.start_date, result.end_date, result.dispatch_date)
	return rows


def get_queue_starts() -> set[str]:
	"""Names of the T&As whose Start is typed: the first queued T&A of each cutting type."""
	return {
		name
		for cutting_type in CUTTING_TYPES
		for name in frappe.get_all(
			TIME_AND_ACTION,
			filters={"cutting_type": cutting_type, "cutting_priority": [">", 0]},
			order_by="cutting_priority asc, name asc",
			limit=1,
			pluck="name",
		)
	}


def store_snapshot(row, *values):
	"""Write changed computed fields without touching `modified`, so an open update editor stays current."""
	snapshot = dict(zip(SNAPSHOT_FIELDS, values, strict=True))
	snapshot["cutting_duration"] = flt(snapshot["cutting_duration"])
	changed = {
		field: value
		for field, value in snapshot.items()
		if value
		!= (getdate(row.get(field)) if row.get(field) and field != "cutting_duration" else row.get(field))
	}
	if changed:
		frappe.db.set_value(TIME_AND_ACTION, row.name, changed, update_modified=False)
	row.update(snapshot)


def reschedule(name: str, previous_type: str | None, current_type: str | None) -> list[dict]:
	"""Reschedule the cutting types a T&A left and joined; a T&A without a type loses its dates."""
	rows = []
	if not current_type:
		row = frappe.db.get_value(TIME_AND_ACTION, name, ["name", "qty", *CUTTING_FIELDS], as_dict=True)
		store_snapshot(row, None, None, None, None)
		rows.append(row)
	for cutting_type in dict.fromkeys(value for value in (previous_type, current_type) if value):
		rows.extend(schedule_cutting_type(cutting_type))
	return rows


def reschedule_changed(doc):
	"""T&A on_update: reschedule when a cutting input or the qty changed."""
	before = doc.get_doc_before_save()
	if not any(doc.has_value_changed(field) for field in (*INPUT_FIELDS, "qty")):
		return
	previous_type = before.cutting_type if before else None
	if previous_type or doc.cutting_type:
		reschedule(doc.name, previous_type, doc.cutting_type)


def save_inputs(name: str, values: dict) -> list[dict]:
	"""Save cutting inputs of one T&A (without touching `modified`) and return the rescheduled rows; a blank number is 0."""
	validate_inputs(values)
	previous_type = frappe.db.get_value(TIME_AND_ACTION, name, "cutting_type")
	frappe.db.set_value(
		TIME_AND_ACTION,
		name,
		{field: flt(value) if field in NUMBER_FIELDS else value or None for field, value in values.items()},
		update_modified=False,
	)
	current_type = values["cutting_type"] if "cutting_type" in values else previous_type
	return reschedule(name, previous_type, current_type or None)


def validate_inputs(values: dict):
	unknown = set(values) - set(INPUT_FIELDS)
	if unknown:
		frappe.throw(
			_("Only Cutting Allocation fields can be saved here: {0}").format(", ".join(sorted(unknown)))
		)
	if values.get("cutting_type") and values["cutting_type"] not in CUTTING_TYPES:
		frappe.throw(_("Cutting Type must be Machine or Manual."))
	for field, label in (
		("cutting_target", _("Cutting Target")),
		("cutting_allocation_qty", _("Cutting Allocation Qty")),
	):
		if flt(values.get(field)) < 0:
			frappe.throw(_("{0} cannot be negative.").format(label))
