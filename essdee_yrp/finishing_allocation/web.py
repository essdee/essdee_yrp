"""/web Planning Finishing Allocation API: every change saves on the server, which returns recomputed dates."""

import frappe
from frappe import _

from essdee_yrp.finishing_allocation.allocation import (
	ALLOCATION,
	ALLOCATION_ROW,
	EDITABLE_FIELDS,
	get_allocation_view,
	merge_lot_rows,
	schedule_allocation,
)
from essdee_yrp.finishing_allocation.auto import get_open_unallocated_lots
from essdee_yrp.time_and_action.create import LOT
from essdee_yrp.time_and_action.sheet import get_pending_counts, get_sheet_tab_rows

UNALLOCATED_LIMIT = 200


@frappe.whitelist()
def get_allocations() -> dict:
	"""Every unit's allocation with live-computed rows, the open Lots and Production Order T&As on no unit yet, and the
	Machine and Manual tab counts of T&As not fully dispatched."""
	names = frappe.get_list(ALLOCATION, pluck="name", order_by="unit_name asc")
	tab_rows = get_sheet_tab_rows()
	return {
		"can_write": bool(frappe.has_permission(ALLOCATION, "write")),
		"can_create": bool(frappe.has_permission(ALLOCATION, "create")),
		"allocations": [get_allocation_view(frappe.get_doc(ALLOCATION, name)) for name in names],
		"unassigned": get_unassigned(tab_rows),
		"pending_counts": get_pending_counts(tab_rows),
	}



@frappe.whitelist()
def get_pending_tab_counts() -> dict[str, int]:
	"""The page's Machine and Manual counts alone, for the Finishing Allocation tab badge."""
	return get_pending_counts(get_sheet_tab_rows())

def get_unassigned(tab_rows) -> list[dict]:
	"""Open Lots on no unit with their pending qty, then the pending Production Order T&As (no Lot yet)."""
	pending = {row.lot: row for row in tab_rows if row.lot}
	lots = [
		{
			**lot,
			"pending_qty": pending[lot["lot"]].pending_qty if lot["lot"] in pending else lot["planned_qty"],
			"is_pending": lot["lot"] in pending and pending[lot["lot"]].is_pending,
		}
		for lot in get_unallocated_lots()
	]
	orders = [
		{
			"lot": None,
			"ppo": row.ppo,
			"time_and_action": row.name,
			"style": row.item,
			"pending_qty": row.pending_qty,
			"is_pending": True,
		}
		for row in tab_rows
		if row.ppo and row.is_pending
	]
	return lots + orders


@frappe.whitelist()
def get_allocation(name: str) -> dict:
	doc = frappe.get_doc(ALLOCATION, name)
	doc.check_permission("read")
	return get_allocation_view(doc)


@frappe.whitelist(methods=["POST"])
def create_allocation(unit: str, start_date: str | None = None, holiday_list: str | None = None) -> dict:
	doc = frappe.get_doc(
		{"doctype": ALLOCATION, "unit": unit, "start_date": start_date or None, "holiday_list": holiday_list}
	)
	doc.insert()
	return get_allocation_view(doc)


@frappe.whitelist(methods=["POST"])
def save_allocation(
	name: str,
	modified: str,
	rows: list | str | None = None,
	start_date: str | None = None,
	holiday_list: str | None = None,
) -> dict:
	"""Replace the rows (order = priority) and editable fields; rows left out are removed."""
	doc = get_latest(name, modified)
	if start_date:
		doc.start_date = start_date
	if holiday_list is not None:
		doc.holiday_list = holiday_list or None
	if rows is not None:
		set_rows(doc, frappe.parse_json(rows) if isinstance(rows, str) else rows)
	doc.save()
	return get_allocation_view(doc)


@frappe.whitelist(methods=["POST"])
def move_row(
	source: str, row: str, target: str, index: int, source_modified: str, target_modified: str
) -> dict:
	"""Move one row to `index` of another unit's allocation; both units recompute in one transaction."""
	source_doc, target_doc = get_latest(source, source_modified), get_latest(target, target_modified)
	moving = next((item for item in source_doc.rows if item.name == row), None)
	if not moving:
		frappe.throw(
			_("Row {0} is not in {1}. Reload and try again.").format(row, source_doc.unit_name or source)
		)
	values = {field: moving.get(field) for field in (*EDITABLE_FIELDS, "frozen_dispatch_date")}
	source_doc.remove(moving)
	source_doc.save()
	insert_row(target_doc, values, int(index))
	target_doc.save()
	return {"source": get_allocation_view(source_doc), "target": get_allocation_view(target_doc)}


@frappe.whitelist(methods=["POST"])
def merge_back(
	name: str,
	modified: str,
	row: str,
	others: dict | str | None = None,
	rows: list | str | None = None,
) -> dict:
	"""Undo a split: every row of `row`'s Lot, in every unit, becomes the Lot's first row in this unit.
	`others` maps each other allocation to the `modified` the user saw; `rows` are pending edits saved with it."""
	doc = get_latest(name, modified)
	if rows is not None:
		set_rows(doc, frappe.parse_json(rows) if isinstance(rows, str) else rows)
	acting = next((item for item in doc.rows if item.name == row), None)
	if not acting:
		frappe.throw(_("Row {0} is not in {1}. Reload and try again.").format(row, doc.unit_name or name))
	others = (frappe.parse_json(others) if isinstance(others, str) else others) or {}
	updated = []
	for other in get_other_allocations(acting.lot, name):
		other_doc = get_latest(other, others.get(other))
		merge_lot_rows(other_doc, acting.lot, keep_first=False)
		other_doc.save()
		updated.append(get_allocation_view(other_doc))
	merge_lot_rows(doc, acting.lot)
	doc.save()
	return {"allocation": get_allocation_view(doc), "others": updated}


def get_other_allocations(lot, name) -> list:
	return frappe.get_all(
		ALLOCATION_ROW,
		filters={"parenttype": ALLOCATION, "lot": lot, "parent": ["!=", name]},
		pluck="parent",
		distinct=True,
	)


@frappe.whitelist(methods=["POST"])
def add_lots(name: str, modified: str, lots: list | str) -> dict:
	"""Append rows [{lot, target, quantity}] at the bottom of the unit."""
	doc = get_latest(name, modified)
	for values in frappe.parse_json(lots) if isinstance(lots, str) else lots:
		doc.append("rows", {field: values.get(field) for field in EDITABLE_FIELDS})
	doc.save()
	return get_allocation_view(doc)


@frappe.whitelist(methods=["POST"])
def freeze_dispatch_dates(name: str, modified: str) -> dict:
	"""Baseline: copy every row's Revised Dispatch Date (the T&A Dispatch date) into Frozen Dispatch Date."""
	doc = get_latest(name, modified)
	for row, values in zip(doc.rows, schedule_allocation(doc), strict=True):
		row.frozen_dispatch_date = values["revised_dispatch_date"]
	doc.save()
	return get_allocation_view(doc)


@frappe.whitelist()
def get_unallocated_lots(search: str | None = None) -> list[dict]:
	"""Lots with an In Progress T&A or a Finishing Plan that is not Done, and on no allocation row."""
	candidates = get_open_unallocated_lots()
	lots = frappe.get_list(
		LOT,
		filters={"name": ["in", list(candidates) or [""]]},
		or_filters={"name": ["like", f"%{search}%"], "item": ["like", f"%{search}%"]} if search else None,
		fields=["name", "item", "total_planned_qty", "total_order_quantity"],
		order_by="name asc",
		limit=UNALLOCATED_LIMIT,
	)
	return [
		{
			**candidates[lot.name],
			"style": lot.item,
			"planned_qty": lot.total_planned_qty or lot.total_order_quantity,
		}
		for lot in lots
	]


def get_latest(name, modified):
	"""The allocation for writing; refuses a save based on an older version."""
	doc = frappe.get_doc(ALLOCATION, name)
	doc.check_permission("write")
	if str(doc.modified) != str(modified):
		frappe.throw(
			_("{0} was changed by someone else. Reload to see the latest rows.").format(
				doc.unit_name or name
			),
			frappe.TimestampMismatchError,
		)
	return doc


def set_rows(doc, rows):
	"""Rows in the given order; existing rows keep their stored dates and frozen dispatch date."""
	existing = {row.name: row for row in doc.rows}
	doc.set("rows", [])
	for values in rows:
		editable = {field: values.get(field) for field in EDITABLE_FIELDS}
		row = existing.get(values.get("name"))
		if row:
			row.update(editable)
		doc.append("rows", row or editable)
	renumber(doc)


def insert_row(doc, values, index):
	doc.append("rows", values, position=max(0, min(index, len(doc.rows))))
	renumber(doc)


def renumber(doc):
	for position, row in enumerate(doc.rows, start=1):
		row.idx = position
