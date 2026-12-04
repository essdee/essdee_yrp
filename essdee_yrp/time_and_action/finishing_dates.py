"""Auto actual dates for the Ironing + Packing and Dispatch actions from a Finishing Plan's GRNs and dispatches."""

from datetime import date

import frappe
from frappe.utils import flt, getdate

from essdee_yrp.finishing.packing import get_finishing_packing_summary
from essdee_yrp.finishing.status import get_finishing_plan_total_cutting, get_set_item_parts_count
from essdee_yrp.time_and_action.auto_date import (
	get_actual_date_percentage,
	get_process_names,
	sync_auto_actual_dates,
)

DISPATCH_ACTION = "DISPATCH"
GOODS_RECEIVED_NOTE = "YRP Goods Received Note"


def apply_finishing_plan(finishing_doc, cancelled_on=None) -> None:
	"""Date the lot's Ironing + Packing and Dispatch actions at their first threshold crossing.

	Later GRNs and dispatches never move a date. Cancelling a document posted on `cancelled_on` recomputes
	the dates from that day on, and every date once the plan is no longer Dispatched.
	"""
	percentage = get_actual_date_percentage()
	if not percentage or not finishing_doc.work_order or not finishing_doc.lot:
		return
	dates = get_finishing_actual_dates(finishing_doc, percentage)
	sync_auto_actual_dates(finishing_doc.lot, dates, get_keep_before(dates, cancelled_on))


def get_keep_before(dates: dict, cancelled_on):
	"""Day before which automation dates stay: all on a submit, none once a cancel undoes Dispatched."""
	if not cancelled_on:
		return date.max
	is_dispatched = all(day for action, day in dates.items() if action != DISPATCH_ACTION)
	return getdate(cancelled_on) if is_dispatched else None


def get_finishing_actual_dates(finishing_doc, percentage: float) -> dict:
	"""{action: date or None}: packing actions from the GRN behind Dispatched, Dispatch from the dispatches."""
	dispatches = get_dispatches(finishing_doc)
	dispatched_on = get_threshold_date(
		dispatches, get_finishing_plan_total_cutting(finishing_doc), get_dispatched_percentage()
	)
	packing_date = get_packing_date(finishing_doc, dispatched_on)
	dispatch_date = get_threshold_date(dispatches, get_packed_pieces(finishing_doc), percentage)
	process_names = get_process_names(
		frappe.db.get_value("YRP Work Order", finishing_doc.work_order, "process_name")
	)
	return {
		**dict.fromkeys(get_process_actions(process_names), packing_date),
		DISPATCH_ACTION: dispatch_date,
	}


def get_dispatched_percentage() -> float:
	"""The Finishing Plan status rule's Dispatched threshold, as a percentage of cutting quantity."""
	return flt(frappe.db.get_single_value("SD YRP MRP Settings", "partially_dispatched_percentage"))


def get_process_actions(process_names: list[str]) -> list[str]:
	if not process_names:
		return []
	return frappe.get_all("SD YRP Action", filters={"process_name": ["in", process_names]}, pluck="name")


def get_dispatches(finishing_doc) -> list[tuple]:
	"""[(posting date, pieces)] of the plan's live dispatches, in posting order."""
	logs = [
		row
		for row in finishing_doc.get("finishing_plan_dispatch_logs") or []
		if not row.cancelled and row.posting_date
	]
	logs.sort(key=lambda row: (getdate(row.posting_date), str(row.posting_time or ""), row.idx or 0))
	return [(getdate(row.posting_date), flt(row.dispatch_pieces)) for row in logs]


def get_threshold_date(dispatches: list[tuple], base_quantity: float, percentage: float):
	"""Posting date of the first dispatch at which the running total reaches `percentage` % of `base_quantity`."""
	if flt(base_quantity) <= 0:
		return None
	required = flt(base_quantity) * flt(percentage) / 100
	total = 0.0
	for posting_date, pieces in dispatches:
		total += pieces
		if total > 0 and total >= required - 1e-6:
			return posting_date
	return None


def get_packing_date(finishing_doc, dispatched_on):
	"""Posting date of the last packing GRN on or before the dispatch that made the plan Dispatched."""
	if not dispatched_on:
		return None
	dates = frappe.get_all(
		GOODS_RECEIVED_NOTE,
		filters={
			"against": "YRP Work Order",
			"against_id": finishing_doc.work_order,
			"lot": finishing_doc.lot,
			"docstatus": 1,
			"is_return": 0,
			"includes_packing": 1,
			"from_finishing": 1,
			"posting_date": ["<=", dispatched_on],
		},
		pluck="posting_date",
	)
	return max(dates, default=None)


def get_packed_pieces(finishing_doc) -> float:
	"""Packed boxes converted to pieces, as the Finishing Plan dispatch totals convert dispatched boxes."""
	parts_count = get_set_item_parts_count(finishing_doc)
	summary = get_finishing_packing_summary(finishing_doc)
	if summary.dynamic_ratio_packing:
		return flt(summary.total_packed) * parts_count
	boxes = sum(flt(row.quantity) for row in finishing_doc.get("finishing_plan_grn_details") or [])
	return boxes * flt(finishing_doc.pieces_per_box) * parts_count
