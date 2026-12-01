"""Live facts per Lot for the Finishing Allocation: Finishing Plan, Work Order, MRP, status and T&A."""

import frappe
from frappe.utils import flt

from essdee_yrp.finishing.box_sticker import get_missing_box_sticker_prices
from essdee_yrp.lot_pricing import get_explicit_lot_price_map, get_production_order_price_map
from essdee_yrp.time_and_action.create import LOT, TIME_AND_ACTION
from essdee_yrp.time_and_action.web import add_progress

FINISHING_PLAN = "SD YRP Finishing Plan"
WORK_ORDER = "YRP Work Order"
PRODUCTION_ORDER = "YRP Production Order"
# Partially Dispatched and every later fp_status: the sheet already calls these lots Dispatched.
DONE_STATUSES = (
	"Partially Dispatched",
	"Dispatched",
	"Fully Dispatched",
	"Ready for Audit",
	"Audit Completed",
	"Auto Closed",
	"OCR Completed",
	"P&L Submitted",
)
MRP_UPDATED = "Updated"
MRP_NOT_UPDATED = "Not updated"
MRP_NO_PPO = "No PPO"


def is_done_status(fp_status) -> bool:
	return fp_status in DONE_STATUSES


def get_lot_facts(lots) -> dict:
	"""{lot: facts} for every Lot, read in a few batched queries."""
	lots = sorted(set(lots))
	if not lots:
		return {}
	facts = {
		row.name: frappe._dict(row, lot=row.name)
		for row in frappe.get_all(
			LOT,
			filters={"name": ["in", lots]},
			fields=["name", "item", "total_planned_qty", "total_order_quantity", "production_order"],
		)
	}
	add_finishing_plans(facts)
	add_time_and_actions(facts)
	for lot_facts in facts.values():
		lot_facts.is_done = is_done_status(lot_facts.fp_status)
		lot_facts.lot_planned_qty = get_lot_planned_qty(lot_facts)
		lot_facts.mrp_status = get_mrp_status(lot_facts)
		lot_facts.status = get_status_label(lot_facts)
	return facts


def add_finishing_plans(facts):
	plans = frappe.get_all(
		FINISHING_PLAN,
		filters={"lot": ["in", list(facts)], "docstatus": ["<", 2]},
		fields=["name", "lot", "work_order", "fp_status"],
		order_by="creation asc",
	)
	for plan in plans:
		facts[plan.lot].update(finishing_plan=plan.name, work_order=plan.work_order, fp_status=plan.fp_status)
	work_orders = [plan.work_order for plan in plans if plan.work_order]
	details = {
		row.name: row
		for row in frappe.get_all(
			WORK_ORDER,
			filters={"name": ["in", work_orders or [""]]},
			fields=["name", "planned_quantity", "supplier", "supplier_name", "status"],
		)
	}
	for lot_facts in facts.values():
		work_order = details.get(lot_facts.work_order)
		if work_order:
			lot_facts.update(
				work_order_qty=work_order.planned_quantity,
				work_order_unit=work_order.supplier,
				work_order_unit_name=work_order.supplier_name,
				work_order_status=work_order.status,
			)


def add_time_and_actions(facts):
	rows = frappe.get_all(
		TIME_AND_ACTION,
		filters={"against": LOT, "against_id": ["in", list(facts)], "status": "In Progress"},
		fields=["name", "against_id"],
	)
	add_progress(rows)
	for row in rows:
		facts[row.against_id].update(time_and_action=row.name, next_action=row.next_action)


def get_lot_planned_qty(lot_facts) -> float:
	"""The packing Work Order's planned qty, else the Lot's planned qty, else its order qty (Lots rarely fill planned qty)."""
	return (
		flt(lot_facts.work_order_qty)
		or flt(lot_facts.total_planned_qty)
		or flt(lot_facts.total_order_quantity)
	)


def get_mrp_status(lot_facts) -> str:
	"""The packing Work Order submit rule: every size needs a Lot-wise MRP unless the PPO skips Box Stickers."""
	if not lot_facts.production_order:
		return MRP_NO_PPO
	if lot_facts.work_order:
		return MRP_NOT_UPDATED if get_missing_box_sticker_prices(lot_facts.work_order) else MRP_UPDATED
	production_order = frappe.get_cached_doc(PRODUCTION_ORDER, lot_facts.production_order)
	if production_order.skip_box_sticker_print:
		return MRP_UPDATED
	sizes = get_production_order_price_map(production_order)
	prices = get_explicit_lot_price_map(lot_facts.lot, lot_facts.production_order)
	is_updated = bool(sizes) and all(flt(prices.get(size)) > 0 for size in sizes)
	return MRP_UPDATED if is_updated else MRP_NOT_UPDATED


def get_status_label(lot_facts) -> str:
	if lot_facts.is_done:
		return "Done"
	if lot_facts.fp_status:
		return lot_facts.fp_status
	if lot_facts.next_action:
		return f"No Work Order · {lot_facts.next_action}"
	return "No Work Order"
