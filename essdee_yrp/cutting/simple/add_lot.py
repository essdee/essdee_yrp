import frappe
from frappe import _
from frappe.utils import flt, nowdate

from essdee_yrp.bulk_work_order import new_work_order
from essdee_yrp.cutting.simple.config import (
	check_simple_user,
	get_cutting_process,
	get_simple_suppliers,
	get_user_simple_suppliers,
	is_cutting_work_order,
)
from essdee_yrp.garment_work_order import calculate_garment_work_order

PAGE_LENGTH = 20


@frappe.whitelist()
def search_addable_lots(search=None):
	"""Lots whose IPD has a cutting process and no cutting Work Order at a Simple Cutting unit yet."""
	check_simple_user()
	taken = get_lots_with_simple_work_order()
	rows = frappe.db.sql(
		"""
		SELECT lot.name, lot.item
		FROM `tabSD YRP Lot` lot
		JOIN `tabYRP Item Production Detail` ipd ON ipd.name = lot.production_detail
		WHERE IFNULL(ipd.cutting_process, '') != ''
			AND (lot.name LIKE %(search)s OR lot.item LIKE %(search)s)
			AND lot.name NOT IN %(taken)s
		ORDER BY lot.creation DESC
		LIMIT %(limit)s
		""",
		{"search": f"%{search or ''}%", "taken": taken or [""], "limit": PAGE_LENGTH},
		as_dict=True,
	)
	return [{"name": row.name, "description": row.item} for row in rows]


def get_lots_with_simple_work_order():
	return list({row.lot for row in get_simple_cutting_work_orders()})


def get_simple_cutting_work_orders(lot=None):
	"""Draft and submitted cutting Work Orders at any Simple Cutting unit."""
	suppliers = get_simple_suppliers()
	if not suppliers:
		return []
	filters = {"docstatus": ["<", 2], "supplier": ["in", suppliers]}
	if lot:
		filters["lot"] = lot
	rows = frappe.get_all(
		"YRP Work Order",
		filters=filters,
		fields=["name", "lot", "supplier", "process_name", "production_detail"],
		order_by="creation",
	)
	return [row for row in rows if is_cutting_work_order(row)]


@frappe.whitelist()
def create_lot_work_order(lot, supplier):
	"""Create and submit the lot's cutting Work Order at a Simple Cutting unit for the full lot quantity."""
	check_simple_user()
	if supplier not in get_user_simple_suppliers():
		frappe.throw(_("{0} is not a Simple Cutting unit.").format(supplier))
	lot_doc = get_lot(lot)
	header = frappe._dict(
		process_name=get_cutting_process(lot_doc.production_detail),
		supplier=supplier,
		source_location=supplier,
		wo_date=nowdate(),
		planned_start_date=nowdate(),
		planned_end_date=nowdate(),
		expected_delivery_date=nowdate(),
	)
	row = frappe._dict(lot=lot, item=lot_doc.item, production_detail=lot_doc.production_detail)
	work_order = new_work_order(header, row)
	work_order.insert()
	quantities = [
		{"source_row": row.name, "qty": row.quantity}
		for row in lot_doc.lot_order_details
		if flt(row.quantity) > 0
	]
	calculate_garment_work_order(work_order.name, quantities)
	work_order = frappe.get_doc("YRP Work Order", work_order.name)
	work_order.submit()
	return {"lot": lot, "work_order": work_order.name}


def get_lot(lot):
	if not lot or not frappe.db.exists("SD YRP Lot", lot):
		frappe.throw(_("Lot {0} does not exist.").format(lot))
	lot_doc = frappe.get_doc("SD YRP Lot", lot)
	if not lot_doc.production_detail:
		frappe.throw(_("Lot {0} has no Item Production Detail.").format(lot))
	if not get_cutting_process(lot_doc.production_detail):
		frappe.throw(
			_("Item Production Detail {0} of Lot {1} has no Cutting Process.").format(
				lot_doc.production_detail, lot
			)
		)
	if not any(flt(row.quantity) > 0 for row in lot_doc.lot_order_details):
		frappe.throw(_("Lot {0} has no order quantity to cut.").format(lot))
	return lot_doc


def validate_new_work_order(doc):
	"""Block a second cutting Work Order for a lot at the Simple Cutting units; reworks stay allowed."""
	if not doc.is_new() or doc.get("is_rework") or not doc.lot or not doc.production_detail:
		return
	if doc.supplier in get_simple_suppliers() and is_cutting_work_order(doc):
		check_no_simple_work_order(doc.lot)


def check_no_simple_work_order(lot):
	existing = get_simple_cutting_work_orders(lot)
	if existing:
		frappe.throw(
			_("Lot {0} already has cutting Work Order {1} at {2}.").format(
				lot, existing[0].name, existing[0].supplier
			)
		)
