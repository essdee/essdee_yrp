"""Finishing Allocation rules: row validation, the one schedule computation, and the read shape."""

from collections import defaultdict

import frappe
from frappe import _
from frappe.utils import flt, getdate

from essdee_yrp.finishing_allocation.schedule import ScheduleRow, get_slip, schedule_rows
from essdee_yrp.finishing_allocation.sources import add_mrp_statuses, get_lot_facts
from essdee_yrp.finishing_allocation.time_and_action_dates import get_time_and_action_dates
from essdee_yrp.leave_allocation.holidays import get_work_station_calendar
from essdee_yrp.time_and_action.holidays import get_company_holidays, get_holiday_calendar
from essdee_yrp.time_and_action.lot_progress import LotProgress
from essdee_yrp.time_and_action.sheet import get_completed_lots, get_sheet_tab_rows

ALLOCATION = "SD YRP Finishing Allocation"
ALLOCATION_ROW = "SD YRP Finishing Allocation Row"
SNAPSHOT_FIELDS = ("planned_qty", "duration", "start_date", "end_date", "revised_dispatch_date")
EDITABLE_FIELDS = ("lot", "quantity", "target", "accessory_details", "remarks")


def validate_rows(doc):
	for row in doc.rows:
		if flt(row.target) <= 0:
			frappe.throw(
				_("Row {0}: Target of Lot {1} must be greater than zero.").format(
					row.idx, frappe.bold(row.lot)
				)
			)
		if row.quantity and row.quantity < 0:
			frappe.throw(_("Row {0}: Split Quantity cannot be negative.").format(row.idx))
	for lot, rows in get_lot_rows(doc).items():
		if sum(1 for row in rows if not row.quantity) > 1:
			frappe.throw(
				_("Lot {0} is on more than one row. Set a Split Quantity on every row but one.").format(
					frappe.bold(lot)
				)
			)


def get_lot_rows(doc) -> dict:
	"""{lot: rows} across this allocation and every other allocation, for split checks."""
	lots = {row.lot for row in doc.rows}
	by_lot = defaultdict(list)
	for row in doc.rows:
		by_lot[row.lot].append(row)
	if lots:
		for row in frappe.get_all(
			ALLOCATION_ROW,
			filters={"parenttype": ALLOCATION, "parent": ["!=", doc.name or ""], "lot": ["in", list(lots)]},
			fields=["lot", "quantity"],
		):
			by_lot[row.lot].append(row)
	return by_lot


def get_calendar(doc):
	if doc.get("work_station"):
		return get_work_station_calendar(doc.work_station)
	return get_holiday_calendar(doc.holiday_list) if doc.holiday_list else get_company_holidays()


def get_planned_quantities(doc, facts) -> tuple[list, set]:
	"""Quantity per row: its Split Quantity, else the Lot's qty (sources.get_lot_qty) less the other rows' split quantities.
	Also the Lots whose split quantities add up to more than the Lot's qty."""
	split_totals = {lot: sum(flt(row.quantity) for row in rows) for lot, rows in get_lot_rows(doc).items()}
	quantities, excess = [], set()
	for row in doc.rows:
		lot_qty = get_fact(facts, row.lot, "lot_qty")
		if split_totals[row.lot] > lot_qty:
			excess.add(row.lot)
		quantities.append(flt(row.quantity) or max(lot_qty - split_totals[row.lot], 0))
	return quantities, excess


def get_fact(facts, lot, field) -> float:
	return flt((facts.get(lot) or {}).get(field))


def get_previous_quantities(doc) -> dict:
	before = doc.get_doc_before_save()
	return {row.name: flt(row.quantity) for row in before.rows} if before else {}


def get_split_changed_rows(doc, previous) -> list:
	"""Rows whose Split Quantity was typed or changed in this save."""
	return [row for row in doc.rows if flt(row.quantity) and previous.get(row.name) != flt(row.quantity)]


def split_off_new_rows(doc, facts, previous):
	"""A Split Qty typed on a Lot's full or balance row splits that qty off into a new row right after it, carrying the
	row's typed fields; the typed row keeps the rest (2018, split 1000 → 1018 + new 1000)."""
	lot_rows = get_lot_rows(doc)
	for row in get_split_changed_rows(doc, previous):
		if row.name not in previous or previous[row.name]:
			continue
		others = sum(flt(item.quantity) for item in lot_rows[row.lot] if item is not row)
		if flt(row.quantity) >= get_fact(facts, row.lot, "lot_qty") - others:
			continue
		values = {field: row.get(field) for field in EDITABLE_FIELDS}
		row.quantity = 0
		doc.append("rows", values, position=doc.rows.index(row) + 1)


def balance_split_rows(doc, facts):
	"""After a Split Quantity edit the Lot's rows keep adding up to its qty: a blank-quantity balance row,
	added right after the edited row, takes the rest and is removed once nothing is left; a lone row typed with the
	full qty becomes a plain unsplit row. The Lot is never changed."""
	previous = get_previous_quantities(doc)
	split_off_new_rows(doc, facts, previous)
	edited = {row.lot: row for row in get_split_changed_rows(doc, previous)}
	lot_rows = get_lot_rows(doc)
	for lot, edited_row in edited.items():
		balance = get_fact(facts, lot, "lot_qty") - sum(flt(row.quantity) for row in lot_rows[lot])
		blank = [row for row in doc.rows if row.lot == lot and not row.quantity]
		has_blank = any(not row.quantity for row in lot_rows[lot])
		if balance > 0 and not has_blank:
			position = doc.rows.index(edited_row) + 1
			doc.append("rows", {"lot": lot, "target": edited_row.target}, position=position)
		elif balance <= 0:
			for row in blank:
				doc.remove(row)
			if balance == 0 and sum(1 for row in lot_rows[lot] if row.quantity) == 1:
				edited_row.quantity = 0
	for position, row in enumerate(doc.rows, start=1):
		row.idx = position


def merge_lot_rows(doc, lot, keep_first=True):
	"""Undo a split here: the Lot's first row (when `keep_first`) stays at its position as the full-lot row
	with a blank quantity; the Lot's other rows are removed."""
	rows = [row for row in doc.rows if row.lot == lot]
	if keep_first and rows:
		rows.pop(0).quantity = 0
	for row in rows:
		doc.remove(row)
	for position, row in enumerate(doc.rows, start=1):
		row.idx = position


def schedule_allocation(doc, facts=None) -> list[dict]:
	"""Every row's planned qty and dates from live Lot facts; End and Rev Dispatch are the Lot's T&A packing and Dispatch dates."""
	facts = get_lot_facts([row.lot for row in doc.rows]) if facts is None else facts
	quantities, excess = get_planned_quantities(doc, facts)
	calendar = get_calendar(doc)
	inputs = [
		ScheduleRow(
			quantity,
			flt(row.target),
			bool(facts.get(row.lot, {}).get("is_done")),
			getdate(row.start_date) if row.start_date else None,
			getdate(row.end_date) if row.end_date else None,
		)
		for row, quantity in zip(doc.rows, quantities, strict=True)
	]
	results = schedule_rows(inputs, doc.start_date, calendar)
	time_and_action_dates = get_time_and_action_dates({row.lot for row in doc.rows})
	scheduled = []
	for row, quantity, result, values in zip(doc.rows, quantities, results, inputs, strict=True):
		dates = time_and_action_dates.get(row.lot, {})
		revised = dates.get("revised_dispatch_date") or (
			row.revised_dispatch_date if values.is_done else None
		)
		scheduled.append(
			{
				"planned_qty": quantity,
				"duration": result.duration,
				"start_date": result.start_date,
				"end_date": dates.get("end_date") or result.end_date,
				"revised_dispatch_date": revised,
				"slip": get_slip(revised, row.frozen_dispatch_date, calendar),
				"split_excess": row.lot in excess,
			}
		)
	return scheduled


def apply_schedule(doc):
	"""Balance edited splits, then write the computed snapshot onto every row; the /web tab flags splits that exceed the Lot's qty."""
	if not doc.rows:
		return
	facts = get_lot_facts([row.lot for row in doc.rows])
	balance_split_rows(doc, facts)
	for row, values in zip(doc.rows, schedule_allocation(doc, facts), strict=True):
		row.update({field: values[field] for field in SNAPSHOT_FIELDS})


def spread_pending(planned: list[float], pending: float) -> list[float]:
	"""A Lot's pending qty over its rows: the first rows are dispatched first and the last row takes any excess, so the rows add up to `pending`."""
	dispatched = max(sum(planned) - pending, 0)
	spread = []
	for quantity in planned:
		taken = min(quantity, dispatched)
		dispatched -= taken
		spread.append(quantity - taken)
	spread[-1] += max(pending - sum(planned), 0)
	return spread


def get_pending_quantities(doc, scheduled) -> tuple[list, set]:
	"""Pending qty per row and the Lots pending on the Machine or Manual tab. A Lot's pending qty is its In Progress T&As'
	pending qty, else its rows' qty less the dispatched pieces; split rows share it (spread_pending)."""
	lots = {row.lot for row in doc.rows}
	pending, pending_lots = {}, set()
	for tab_row in get_sheet_tab_rows(lots):
		pending[tab_row.lot] = pending.get(tab_row.lot, 0) + tab_row.pending_qty
		if tab_row.is_pending:
			pending_lots.add(tab_row.lot)
	planned = defaultdict(list)
	for row, values in zip(doc.rows, scheduled, strict=True):
		planned[row.lot].append(flt(values["planned_qty"]))
	dispatched = LotProgress(lots - set(pending)).dispatched_pieces
	spread = {
		lot: iter(spread_pending(rows, pending.get(lot, max(sum(rows) - dispatched.get(lot, 0), 0))))
		for lot, rows in planned.items()
	}
	return [next(spread[row.lot]) for row in doc.rows], pending_lots


def get_allocation_view(doc) -> dict:
	"""The allocation with live-computed rows, as the /web tab shows it; `is_pending` rows are the Lots pending on the Machine or Manual tab."""
	facts = get_lot_facts([row.lot for row in doc.rows])
	add_mrp_statuses(facts)
	completed = get_completed_lots(list(facts))
	scheduled = schedule_allocation(doc, facts) if doc.rows else []
	pending_quantities, pending_lots = get_pending_quantities(doc, scheduled)
	split_lots = {row.lot for row in doc.rows if row.quantity}
	rows = []
	for row, values, pending_qty in zip(doc.rows, scheduled, pending_quantities, strict=True):
		lot_facts = facts.get(row.lot) or frappe._dict()
		rows.append(
			{
				"name": row.name,
				**{field: row.get(field) for field in EDITABLE_FIELDS},
				"quantity": row.quantity or None,
				"is_balance": not row.quantity and row.lot in split_lots,
				**values,
				"pending_qty": pending_qty,
				"is_pending": row.lot in pending_lots,
				"frozen_dispatch_date": row.frozen_dispatch_date,
				"style": lot_facts.item,
				"is_done": bool(lot_facts.is_done),
				"is_cutting_completed": bool(lot_facts.is_cutting_completed),
				"is_completed": row.lot in completed,
				"is_open": bool(lot_facts.is_open),
				"status": lot_facts.status,
				"fp_status": lot_facts.fp_status,
				"finishing_plan": lot_facts.finishing_plan,
				"work_order": lot_facts.work_order,
				"work_order_status": lot_facts.work_order_status,
				"work_order_unit": lot_facts.work_order_unit,
				"work_order_unit_name": lot_facts.work_order_unit_name,
				"mrp_status": lot_facts.mrp_status,
				"time_and_action": lot_facts.time_and_action,
				"next_action": lot_facts.next_action,
			}
		)
	return {
		"name": doc.name,
		"unit": doc.unit,
		"unit_name": doc.unit_name,
		"start_date": doc.start_date,
		"holiday_list": doc.holiday_list,
		"work_station": doc.get("work_station"),
		"modified": str(doc.modified),
		"rows": rows,
	}
