"""The Lot's (or Production Order's) open T&A owns the finishing dates: the allocation End shows its packing date and Rev Dispatch its Dispatch date."""

import frappe
from frappe.utils import getdate

ALLOCATION = "SD YRP Finishing Allocation"
ALLOCATION_ROW = "SD YRP Finishing Allocation Row"
TIME_AND_ACTION = "SD YRP Time and Action"
TIME_AND_ACTION_DETAIL = "SD YRP Time and Action Detail"
LOT = "SD YRP Lot"
DISPATCH_FIELDS = {"DISPATCH": "revised_dispatch_date"}
OPEN_STATUS = "In Progress"


def get_packing_actions(actions) -> set:
	"""Actions whose process includes packing (Ironing and Packing)."""
	processes = frappe.get_all("YRP Process", filters={"includes_packing": 1}, pluck="name")
	if not actions or not processes:
		return set()
	return set(
		frappe.get_all(
			"SD YRP Action",
			filters={"name": ["in", list(actions)], "process_name": ["in", processes]},
			pluck="name",
		)
	)


def get_open_time_and_actions(against_ids) -> list:
	"""Open T&As of Lots and Production Orders."""
	if not against_ids:
		return []
	return frappe.get_all(
		TIME_AND_ACTION,
		filters={"against_id": ["in", list(against_ids)], "status": OPEN_STATUS},
		fields=["name", "against_id"],
		order_by="creation asc",
	)


def get_time_and_action_dates(against_ids) -> dict:
	"""{lot or production order: {"end_date": packing date, "revised_dispatch_date": Dispatch date}} of its open T&A
	(actual, else rescheduled)."""
	owners = {row.name: row.against_id for row in get_open_time_and_actions(set(against_ids))}
	if not owners:
		return {}
	rows = frappe.get_all(
		TIME_AND_ACTION_DETAIL,
		filters={"parenttype": TIME_AND_ACTION, "parent": ["in", list(owners)]},
		fields=["parent", "action", "actual_date", "rescheduled_date"],
		order_by="idx asc",
	)
	packing = get_packing_actions({row.action for row in rows})
	dates = {}
	for row in rows:
		field = "end_date" if row.action in packing else DISPATCH_FIELDS.get(row.action)
		value = row.actual_date or row.rescheduled_date
		if field and value:
			dates.setdefault(owners[row.parent], {})[field] = getdate(value)
	return dates


def refresh_allocation_dates(doc, method=None) -> None:
	"""T&A on_update: the Lot's or Production Order's allocation rows show its packing and Dispatch dates."""
	if not doc.against_id:
		return
	dates = get_time_and_action_dates({doc.against_id}).get(doc.against_id)
	if not dates:
		return
	field = "lot" if doc.against == LOT else "production_order"
	for name in frappe.get_all(
		ALLOCATION_ROW, filters={"parenttype": ALLOCATION, field: doc.against_id}, pluck="name"
	):
		frappe.db.set_value(ALLOCATION_ROW, name, dates, update_modified=False)
