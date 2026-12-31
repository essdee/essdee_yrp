import frappe
from frappe import _
from frappe.model.workflow import apply_workflow
from frappe.utils import flt, getdate
from yrp.yrp.doctype.yrp_process_cost.yrp_process_cost import is_flat_process_cost
from yrp.yrp.doctype.yrp_work_order.yrp_work_order import get_process_cost_rate

from essdee_yrp.bulk_work_order import PENDING_PROCESS_COST_STATES, get_process_cost_state, new_work_order
from essdee_yrp.bulk_work_order.process_cost import get_allowed_actions

PROCESS_COST = "YRP Process Cost"


def get_line_work_order(header, lot, item, production_detail=None):
	"""Unsaved Work Order for one assignment line, so the Work Order's own Process Cost lookup runs."""
	return new_work_order(header, frappe._dict(lot=lot, item=item, production_detail=production_detail))


def get_rate_source(header, lot, item, production_detail=None):
	"""{rate, process_cost}: the cost a Work Order for this lot line would fetch (approved, else pending).

	Rate is None when there is no cost, or when it is priced per attribute value instead of one flat rate.
	"""
	work_order = get_line_work_order(header, lot, item, production_detail)
	name = get_process_cost_state(work_order)[0] if header.get("supplier") else None
	if not name:
		return {"rate": None, "process_cost": None, "priced_by": None}
	process_cost = frappe.get_doc(PROCESS_COST, name)
	if not is_flat_process_cost(process_cost):
		return {"rate": None, "process_cost": name, "priced_by": process_cost.attribute}
	return {"rate": get_process_cost_rate(item, 0, process_cost), "process_cost": name, "priced_by": None}


def ensure_line_process_cost(header, line):
	"""Process Cost the line's Work Order will use.

	An unchanged rate keeps the cost the Work Order already fetches. A changed rate gets a Process Cost for
	this Lot at that rate (an identical one is reused), moved as far through approval as the user may.
	"""
	current = get_rate_source(header, line.lot, line.item, line.production_detail)
	if not flt(line.rate) or (current["rate"] is not None and flt(current["rate"], 3) == flt(line.rate, 3)):
		return current["process_cost"]
	work_order = get_line_work_order(header, line.lot, line.item, line.production_detail)
	name = get_matching_lot_process_cost(work_order, line.rate) or create_lot_process_cost(
		work_order, line.rate, current["process_cost"]
	)
	advance(name)
	return name


def get_lot_filters(work_order):
	return [
		["process_name", "=", work_order.process_name],
		["item", "=", work_order.item],
		["supplier", "=", work_order.supplier],
		["lot", "=", work_order.lot],
		["is_expired", "=", 0],
		["is_rework", "=", 0],
	]


def get_matching_lot_process_cost(work_order, rate):
	"""This Lot's flat cost at the same rate, valid on the Work Order date and not rejected or cancelled."""
	on_date = getdate(work_order.wo_date)
	for row in frappe.get_all(
		PROCESS_COST,
		filters=[*get_lot_filters(work_order), ["from_date", "<=", on_date], ["docstatus", "<", 2]],
		fields=["name", "to_date", "docstatus", "workflow_state"],
		order_by="from_date desc, creation desc",
	):
		if row.to_date and getdate(row.to_date) < on_date:
			continue
		if row.docstatus == 0 and row.workflow_state not in PENDING_PROCESS_COST_STATES:
			continue
		process_cost = frappe.get_doc(PROCESS_COST, row.name)
		if is_flat_process_cost(process_cost) and flt(
			get_process_cost_rate(work_order.item, 0, process_cost), 3
		) == flt(rate, 3):
			return row.name
	return None


def get_tax_slab(work_order, source):
	"""Tax Slab of the cost being replaced, else of the latest cost for this process and supplier or item."""
	if source:
		return frappe.db.get_value(PROCESS_COST, source, "tax_slab")
	base = {"process_name": work_order.process_name, "docstatus": ["<", 2]}
	for scope in (
		{"supplier": work_order.supplier, "item": work_order.item},
		{"supplier": work_order.supplier},
		{"item": work_order.item},
	):
		tax_slab = frappe.db.get_value(PROCESS_COST, {**base, **scope}, "tax_slab", order_by="creation desc")
		if tax_slab:
			return tax_slab
	frappe.throw(
		_("No Process Cost for {0} to copy a Tax Slab from. Create one in Process Cost.").format(
			work_order.process_name
		)
	)


def create_lot_process_cost(work_order, rate, source=None):
	process_cost = frappe.new_doc(PROCESS_COST)
	process_cost.update(
		{
			"process_name": work_order.process_name,
			"supplier": work_order.supplier,
			"item": work_order.item,
			"lot": work_order.lot,
			"uom": frappe.db.get_value("Item", work_order.item, "stock_uom"),
			"from_date": work_order.wo_date,
			"tax_slab": get_tax_slab(work_order, source),
		}
	)
	process_cost.append("process_cost_values", {"min_order_qty": 0, "price": flt(rate)})
	process_cost.insert()
	return process_cost.name


def advance(name):
	"""Apply the furthest workflow step this user may (Approve, else Send for Approval)."""
	actions = get_allowed_actions(name)
	if not actions:
		return
	for action in actions[-1]["actions"]:
		apply_workflow(frappe.get_doc(PROCESS_COST, name), action)
