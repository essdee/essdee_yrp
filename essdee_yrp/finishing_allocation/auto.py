"""Open Lots go onto their finishing unit: the T&A's planned supplier with an allocation, else the packing Work Order's supplier."""

from collections import defaultdict

import frappe

from essdee_yrp.finishing_allocation.allocation import ALLOCATION, ALLOCATION_ROW
from essdee_yrp.finishing_allocation.sources import DONE_STATUSES, FINISHING_PLAN, WORK_ORDER
from essdee_yrp.time_and_action.create import LOT, TIME_AND_ACTION

DEFAULT_TARGET = 12000
IN_PROGRESS = "In Progress"


def get_allocation_units(suppliers) -> set:
	suppliers = [supplier for supplier in suppliers if supplier]
	if not suppliers:
		return set()
	return set(frappe.get_all(ALLOCATION, filters={"unit": ["in", suppliers]}, pluck="unit"))


def get_planned_unit(time_and_action) -> str | None:
	"""The first planned supplier (in row order) that is a Finishing Allocation unit."""
	suppliers = [row.supplier for row in time_and_action.planned_suppliers] if time_and_action else []
	units = get_allocation_units(suppliers)
	return next((supplier for supplier in suppliers if supplier in units), None)


def get_packing_work_order_supplier(lot) -> str | None:
	"""The supplier of the Lot's Finishing Plan Work Order, else of its newest packing Work Order (submitted first)."""
	work_order = frappe.db.get_value(
		FINISHING_PLAN, {"lot": lot, "docstatus": ["<", 2], "work_order": ["is", "set"]}, "work_order"
	)
	if work_order:
		return frappe.db.get_value(WORK_ORDER, work_order, "supplier")
	suppliers = frappe.get_all(
		WORK_ORDER,
		filters={"lot": lot, "includes_packing": 1, "docstatus": ["<", 2]},
		pluck="supplier",
		order_by="docstatus desc, creation desc",
		limit=1,
	)
	return suppliers[0] if suppliers else None


def get_finishing_unit(lot, time_and_action=None) -> str | None:
	"""The T&A's planned finishing unit, else the packing Work Order's supplier when it has an allocation."""
	planned = get_planned_unit(time_and_action)
	if planned:
		return planned
	supplier = get_packing_work_order_supplier(lot)
	return supplier if supplier in get_allocation_units([supplier]) else None


def get_open_unallocated_lots() -> dict:
	"""{lot: {lot, time_and_action, finishing_plan, fp_status}} of open Lots (see is_lot_open) on no allocation row."""
	allocated = set(
		frappe.get_all(ALLOCATION_ROW, filters={"parenttype": ALLOCATION}, pluck="lot", distinct=True)
	)
	in_progress = frappe.get_all(
		TIME_AND_ACTION,
		filters={"against": LOT, "status": IN_PROGRESS},
		fields=["against_id as lot", "name as time_and_action"],
	)
	open_plans = frappe.get_all(
		FINISHING_PLAN,
		filters={"fp_status": ["not in", DONE_STATUSES], "docstatus": ["<", 2]},
		fields=["lot", "name as finishing_plan", "fp_status"],
	)
	lots = {}
	for row in [*in_progress, *open_plans]:
		if row.lot and row.lot not in allocated:
			lots.setdefault(row.lot, frappe._dict(lot=row.lot)).update(row)
	return lots


def allocate_open_lots() -> dict:
	"""Put every open, unallocated Lot onto its finishing unit; {unit: lots} added. Backfills Lots opened before the hooks."""
	by_unit = defaultdict(list)
	for lot, row in sorted(get_open_unallocated_lots().items()):
		unit = get_finishing_unit(lot, get_time_and_action(lot, row.time_and_action))
		if unit:
			by_unit[unit].append(lot)
	for unit, lots in by_unit.items():
		add_lots(unit, lots)
	return dict(by_unit)


def get_time_and_action(lot, name=None):
	name = name or frappe.db.get_value(TIME_AND_ACTION, {"against": LOT, "against_id": lot}, "name")
	return frappe.get_doc(TIME_AND_ACTION, name) if name else None


def get_allocated_unit(lot) -> str | None:
	"""The allocation (named by its unit) that already has a row of `lot`."""
	return frappe.db.get_value(ALLOCATION_ROW, {"parenttype": ALLOCATION, "lot": lot}, "parent")


def is_lot_open(lot, time_and_action=None) -> bool:
	"""The Add lots rule: an In Progress T&A or a Finishing Plan that is not Done."""
	if time_and_action and time_and_action.status == IN_PROGRESS:
		return True
	return bool(
		frappe.db.exists(
			FINISHING_PLAN, {"lot": lot, "docstatus": ["<", 2], "fp_status": ["not in", DONE_STATUSES]}
		)
	)


def allocate_lot(lot, time_and_action=None):
	"""Append the open `lot` to its finishing unit unless it is on any allocation already."""
	if not lot or get_allocated_unit(lot):
		return
	if time_and_action is None:
		time_and_action = get_time_and_action(lot)
	unit = get_finishing_unit(lot, time_and_action)
	if unit and is_lot_open(lot, time_and_action):
		add_lots(unit, [lot])


def allocate_time_and_action_lot(doc, method=None):
	"""T&A on_update."""
	if doc.against == LOT:
		allocate_lot(doc.against_id, doc)


def allocate_work_order_lot(doc, method=None):
	"""Packing Work Order on_update / on_submit."""
	if doc.get("includes_packing"):
		allocate_lot(doc.lot)


def allocate_finishing_plan_lot(doc, method=None):
	"""Finishing Plan on_update."""
	allocate_lot(doc.lot)


def add_lots(unit, lots):
	"""Append `lots` at the bottom with the unit's last target, as Add lots does."""
	allocation = frappe.get_doc(ALLOCATION, unit)
	target = allocation.rows[-1].target if allocation.rows else DEFAULT_TARGET
	for lot in lots:
		allocation.append("rows", {"lot": lot, "target": target})
	allocation.flags.ignore_permissions = True
	allocation.save()
