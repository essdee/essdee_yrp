"""Auto actual dates from Work Order GRNs, for every process except cutting and finishing packing."""

import json

import frappe
from frappe.utils import flt, getdate

from essdee_yrp.time_and_action.auto_date import (
	clear_auto_actual_date,
	get_actual_date_percentage,
	get_process_actions,
	get_process_names,
	set_auto_actual_date,
	sync_auto_actual_dates,
)

WORK_ORDER = "YRP Work Order"


def on_goods_received_note_submit(grn, method=None):
	apply_goods_received_note(grn, cancelled=False)


def on_goods_received_note_cancel(grn, method=None):
	apply_goods_received_note(grn, cancelled=True)


def apply_goods_received_note(grn, cancelled: bool) -> None:
	"""Date the lot's process actions once the threshold is met; clear auto dates once it is not.

	A cancel clears the dates the GRN contributed to (dated on or after it) and recomputes them from the
	remaining GRNs.
	"""
	percentage = get_actual_date_percentage()
	work_order = get_work_order(grn) if percentage else None
	if not work_order:
		return
	process_names = get_process_names(work_order.process_name)
	if get_cutting_process(work_order) in process_names:
		return
	if cancelled:
		date = get_threshold_date(work_order.lot, work_order.process_name, percentage)
		actions = get_process_actions(process_names)
		keep_before = dict.fromkeys(actions, getdate(grn.posting_date))
		sync_auto_actual_dates(work_order.lot, dict.fromkeys(actions, date), keep_before)
		return
	calculated_rows = get_calculated_rows(work_order.lot, [work_order.process_name])
	if is_threshold_met(get_cut_rows(work_order.lot), calculated_rows, percentage):
		if not grn.get("is_return"):
			set_auto_actual_date(work_order.lot, process_names, grn.posting_date)
	else:
		clear_auto_actual_date(work_order.lot, process_names)


def get_work_order(grn):
	"""The non-rework Work Order behind `grn`, or None when this path does not own the GRN."""
	if grn.get("against") != WORK_ORDER or not grn.get("against_id") or grn.get("is_rework"):
		return None
	if grn.get("includes_packing") or grn.get("from_finishing"):
		return None
	work_order = frappe.db.get_value(
		WORK_ORDER,
		grn.against_id,
		["lot", "process_name", "is_rework", "production_detail"],
		as_dict=True,
	)
	if not work_order or work_order.is_rework or not work_order.lot or not work_order.process_name:
		return None
	return work_order


def get_cutting_process(work_order) -> str | None:
	if not work_order.production_detail:
		return None
	return frappe.db.get_value("YRP Item Production Detail", work_order.production_detail, "cutting_process")


LOT_ORDER_DETAIL = "SD YRP Lot Order Detail"
CUT_ROW_FILTERS = {"parenttype": "SD YRP Lot", "parentfield": "lot_order_details"}


def get_cut_rows(lot: str) -> list:
	return frappe.get_all(
		LOT_ORDER_DETAIL,
		filters={"parent": lot, **CUT_ROW_FILTERS},
		fields=["item_variant", "set_combination", "cut_qty"],
	)


def get_lot_cut_quantities(lots) -> dict[str, float]:
	"""{lot: cut qty}: the sum of `get_cut_rows` cut quantities, for many Lots in one query."""
	if not lots:
		return {}
	return {
		row.parent: flt(row.cut_qty)
		for row in frappe.get_all(
			LOT_ORDER_DETAIL,
			filters={"parent": ["in", list(lots)], **CUT_ROW_FILTERS},
			fields=["parent", {"SUM": "cut_qty", "as": "cut_qty"}],
			group_by="parent",
		)
	}


def get_work_orders(lot: str, process_names: list[str]) -> list[str]:
	"""Every submitted, non-rework Work Order of the lot for `process_names`."""
	return frappe.get_all(
		WORK_ORDER,
		filters={"lot": lot, "process_name": ["in", process_names], "docstatus": 1, "is_rework": 0},
		pluck="name",
	)


def get_calculated_rows(lot: str, process_names: list[str]) -> list:
	"""Calculated items of every submitted, non-rework Work Order of the lot for `process_names`."""
	work_orders = get_work_orders(lot, process_names)
	if not work_orders:
		return []
	return frappe.get_all(
		"YRP Work Order Calculated Item",
		filters={"parenttype": WORK_ORDER, "parent": ["in", work_orders]},
		fields=["item_variant", "set_combination", "delivered_quantity", "received_qty"],
	)


def get_item_key(row) -> tuple:
	set_combination = frappe.parse_json(row.get("set_combination")) or {}
	return row.get("item_variant"), json.dumps(set_combination, sort_keys=True, separators=(",", ":"))


def get_item_quantities(cut_rows, calculated_rows) -> dict[tuple, dict]:
	"""Cut, delivered and received per (item_variant, set_combination), summed over the given rows."""
	quantities = {}
	for row in [*cut_rows, *calculated_rows]:
		key = get_item_key(row)
		entry = quantities.setdefault(
			key,
			{
				"item_variant": key[0],
				"set_combination": key[1],
				"cut": 0.0,
				"delivered": 0.0,
				"received": 0.0,
			},
		)
		entry["cut"] += flt(row.get("cut_qty"))
		entry["delivered"] += flt(row.get("delivered_quantity"))
		entry["received"] += flt(row.get("received_qty"))
	return quantities


def is_threshold_met(cut_rows, calculated_rows, percentage: float) -> bool:
	"""Every colour/size/set part with cut qty has delivered and received ≥ `percentage` % of it."""
	rows = [row for row in get_item_quantities(cut_rows, calculated_rows).values() if row["cut"] > 0]
	if not rows:
		return False
	return all(min(row["delivered"], row["received"]) >= row["cut"] * flt(percentage) / 100 for row in rows)


def get_threshold_date(lot: str, process_name: str, percentage: float):
	"""Posting date of the submitted GRN that first takes the lot's `process_name` to the threshold, or None."""
	receipts = frappe.get_all(
		"YRP Work Order Track Piece",
		filters={
			"parenttype": WORK_ORDER,
			"parent": ["in", get_work_orders(lot, [process_name]) or [""]],
			"against": "YRP Goods Received Note",
			"received_qty": [">", 0],
		},
		fields=["item_variant", "set_combination", "received_qty", "date"],
	)
	calculated_rows = get_calculated_rows(lot, [process_name])
	return get_receipt_threshold_date(get_cut_rows(lot), calculated_rows, receipts, percentage)


def get_receipt_threshold_date(cut_rows, calculated_rows, receipts, percentage: float):
	"""First receipt date whose running received total, with today's delivered, meets `is_threshold_met`."""
	delivered = [{**row, "received_qty": 0} for row in calculated_rows]
	for day in sorted({getdate(row.get("date")) for row in receipts if row.get("date")}):
		received = [row for row in receipts if row.get("date") and getdate(row.get("date")) <= day]
		if is_threshold_met(cut_rows, [*delivered, *received], percentage):
			return day
	return None
