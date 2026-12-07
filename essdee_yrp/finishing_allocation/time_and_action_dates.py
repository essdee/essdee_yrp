"""One set of finishing dates: the allocation's End is the T&A packing date, and the T&A Dispatch date is the allocation's Rev Dispatch."""

import frappe
from frappe.utils import getdate

ALLOCATION = "SD YRP Finishing Allocation"
ALLOCATION_ROW = "SD YRP Finishing Allocation Row"
TIME_AND_ACTION = "SD YRP Time and Action"
TIME_AND_ACTION_DETAIL = "SD YRP Time and Action Detail"
LOT = "SD YRP Lot"
DISPATCH_ACTION = "DISPATCH"
OPEN_STATUS = "In Progress"


def get_finishing_end_date(lot):
	"""The Lot's last allocation End (a split Lot finishes with its last row)."""
	dates = frappe.get_all(
		ALLOCATION_ROW,
		filters={"parenttype": ALLOCATION, "lot": lot, "end_date": ["is", "set"]},
		pluck="end_date",
	)
	return getdate(max(dates)) if dates else None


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


def get_fixed_dates(doc) -> dict:
	"""{action: date} a Lot's T&A takes from the Finishing Allocation: its packing actions end on the allocation End."""
	if doc.against != LOT or not doc.against_id:
		return {}
	end_date = get_finishing_end_date(doc.against_id)
	if not end_date:
		return {}
	return dict.fromkeys(get_packing_actions({row.action for row in doc.details}), end_date)


def get_open_time_and_actions(lots) -> list:
	if not lots:
		return []
	return frappe.get_all(
		TIME_AND_ACTION,
		filters={"against": LOT, "against_id": ["in", list(lots)], "status": OPEN_STATUS},
		fields=["name", "against_id"],
		order_by="creation asc",
	)


def get_dispatch_dates(lots) -> dict:
	"""{lot: its open T&A's Dispatch date}."""
	owners = {row.name: row.against_id for row in get_open_time_and_actions(set(lots))}
	if not owners:
		return {}
	rows = frappe.get_all(
		TIME_AND_ACTION_DETAIL,
		filters={"parenttype": TIME_AND_ACTION, "parent": ["in", list(owners)], "action": DISPATCH_ACTION},
		fields=["parent", "rescheduled_date"],
	)
	return {owners[row.parent]: getdate(row.rescheduled_date) for row in rows if row.rescheduled_date}


def sync_time_and_actions(lots) -> None:
	"""Recompute the open T&As of `lots` from the allocation End; `modified` stays, so an open T&A editor keeps working."""
	from essdee_yrp.time_and_action.derived import apply_schedule

	for row in get_open_time_and_actions(set(lots)):
		doc = frappe.get_doc(TIME_AND_ACTION, row.name)
		apply_schedule(doc)
		for child in [*doc.details, *doc.dependent_details]:
			child.db_update()
		doc.db_update()


def get_lot_end_dates(rows) -> dict:
	ends = {}
	for row in rows:
		end_date = getdate(row.end_date) if row.end_date else None
		ends[row.lot] = max(filter(None, (ends.get(row.lot), end_date)), default=None)
	return ends


def sync_allocation(doc) -> None:
	"""Allocation on_update: the T&As of Lots whose End changed follow it; the rows store the T&A Dispatch dates."""
	before = doc.get_doc_before_save()
	previous = get_lot_end_dates(before.rows if before else [])
	current = get_lot_end_dates(doc.rows)
	changed = {lot for lot in {*previous, *current} if previous.get(lot) != current.get(lot)}
	sync_time_and_actions(changed)
	store_dispatch_dates(doc)


def store_dispatch_dates(doc) -> None:
	dispatch_dates = get_dispatch_dates({row.lot for row in doc.rows})
	for row in doc.rows:
		value = dispatch_dates.get(row.lot) or row.revised_dispatch_date
		if value != (getdate(row.revised_dispatch_date) if row.revised_dispatch_date else None):
			row.db_set("revised_dispatch_date", value, update_modified=False)


def sync_all() -> int:
	"""Backfill: every allocation recomputes, its Lots' T&As follow its End, and its rows store their T&A Dispatch dates."""
	names = frappe.get_all(ALLOCATION, pluck="name")
	for name in names:
		doc = frappe.get_doc(ALLOCATION, name)
		doc.flags.ignore_permissions = True
		doc.save()
		sync_time_and_actions({row.lot for row in doc.rows})
		store_dispatch_dates(doc)
	return len(names)
