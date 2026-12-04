import frappe
from frappe import _
from frappe.contacts.doctype.address.address import get_address_display
from frappe.utils import flt, formatdate, getdate, nowdate
from yrp import attribute_links as attribute_db
from yrp.stock.dimensions import append_production_group_filters, get_dimension_fieldnames

from essdee_yrp.api.work_order import (
	_get_work_order_selection_context,
	calculate_fabric_deliverables,
	get_fabric_calculate_context,
)
from essdee_yrp.cutting.movement import _bundle_tracking_disabled, get_location_address, has_cut_stage_items
from essdee_yrp.garment_work_order import calculate_garment_work_order, get_garment_calculate_context
from essdee_yrp.process_cost import get_latest_valid_process_cost, get_lotless_process_cost
from essdee_yrp.work_order_actions import get_delivery_challan_defaults
from essdee_yrp.work_order_hooks import set_includes_packing

GARMENT = "Garment"
FABRIC = "Fabric"
DC_SUBMITTED = "DC Submitted"
DC_DRAFT = "DC Draft"
DC_VIA_CUT_PANEL_MOVEMENT = "DC via Cut Panel Movement"
PENDING_PROCESS_COST_STATES = ("Draft", "Approval Pending")
DELIVERY_CHALLAN_SKIPPED_DEFAULTS = {"items", "item_details", "correction_items", "correction_item_details"}


def new_work_order(header, row):
	"""Unsaved YRP Work Order for one bulk row, filled like the normal Work Order path."""
	work_order = frappe.new_doc("YRP Work Order")
	work_order.update(
		{
			"wo_date": header.get("wo_date") or nowdate(),
			"supplier": header.get("supplier"),
			"supplier_address": get_party_address(header.get("supplier"), header.get("supplier_address")),
			"process_name": header.get("process_name"),
			"planned_start_date": header.get("planned_start_date"),
			"planned_end_date": header.get("planned_end_date"),
			"expected_delivery_date": header.get("expected_delivery_date"),
			"delivery_location": header.get("source_location"),
			"delivery_address": get_party_address(
				header.get("source_location"), header.get("source_address")
			),
			"lot": row.get("lot"),
			"item": row.get("item"),
			"production_detail": row.get("production_detail"),
			"sd_yrp_wo_assignment": row.get("wo_assignment"),
			"sd_yrp_wo_assignment_lot": row.get("assignment_lot"),
		}
	)
	set_includes_packing(work_order)
	return work_order


def get_party_address(party, preferred=None):
	return get_location_address(party, preferred) if party else None


def get_calculation_kind(lot, process_name):
	"""Fabric when the WO form would show Calculate Fabric Deliverables, else Garment."""
	context = _get_work_order_selection_context(lot, process_name)
	return FABRIC if context.get("process_is_cloth_process") else GARMENT


@frappe.whitelist()
def get_calculate_context(
	lot, process_name, item=None, production_detail=None, supplier=None, wo_date=None, source_process=None
):
	"""Calculate pop-up context for one bulk row, built on an unsaved Work Order."""
	frappe.has_permission("YRP Work Order", "create", throw=True)
	frappe.get_doc("SD YRP Lot", lot).check_permission("read")
	header = frappe._dict(process_name=process_name, supplier=supplier, wo_date=wo_date)
	row = frappe._dict(lot=lot, item=item, production_detail=production_detail)
	work_order = new_work_order(header, row)
	kind = get_calculation_kind(lot, process_name)
	if kind == FABRIC:
		context = get_fabric_calculate_context(work_order, source_process)
	else:
		context = get_garment_calculate_context(work_order)
	return {"kind": kind, "context": context}


def get_process_cost_state(work_order):
	"""Return (process cost, status) where status is Approved, Pending or Missing."""
	approved = work_order.get_receivable_process_cost()
	if approved:
		return approved, "Approved"
	pending = get_pending_process_cost(work_order)
	return (pending, "Pending") if pending else (None, "Missing")


def get_pending_process_cost(work_order):
	"""Pending cost for the Lot, then a pending lot-less cost when the Process allows one."""
	if not work_order.process_name or not work_order.item or not work_order.wo_date:
		return None
	status_filters = [["docstatus", "=", 0], ["workflow_state", "in", PENDING_PROCESS_COST_STATES]]
	filters = [
		["process_name", "=", work_order.process_name],
		["item", "=", work_order.item],
		["is_expired", "=", 0],
		["is_rework", "=", 0],
		["from_date", "<=", work_order.wo_date],
		*status_filters,
	]
	if work_order.supplier:
		filters.append(["supplier", "=", work_order.supplier])
	append_production_group_filters(filters, work_order, "YRP Process Cost")
	return get_latest_valid_process_cost(filters, work_order.wo_date) or get_lotless_process_cost(
		work_order, status_filters
	)


def get_calculation_totals(kind, calc_input):
	"""Return (line count, total quantity) of a stored Calculate input."""
	data = frappe.parse_json(calc_input) if calc_input else None
	if not data:
		return 0, 0
	rows = data.get("rows") or []
	if kind == FABRIC:
		rows = [entry for row in rows for entry in row.get("entries") or []]
	quantities = [flt(row.get("qty")) for row in rows if flt(row.get("qty")) > 0]
	return len(quantities), flt(sum(quantities), 3)


def get_calculation_summary(kind, calc_input):
	lines, quantity = get_calculation_totals(kind, calc_input)
	if not lines:
		return ""
	return _("{0} line(s), total {1}").format(lines, frappe.format(quantity, {"fieldtype": "Float"}))


def get_submit_issues(bulk):
	"""Every reason the bulk submit cannot run, collected before anything is created."""
	issues = []
	if bulk.submit_delivery_challans and not bulk.source_warehouse:
		issues.append(_("Set the Source Warehouse of {0}.").format(bulk.source_location))
	for row in bulk.lots:
		label = _("Row {0} (Lot {1})").format(row.idx, row.lot)
		if not row.calc_input:
			issues.append(_("{0}: click Calculate first.").format(label))
		if row.process_cost_status != "Approved":
			issues.append(_("{0}: no approved Process Cost ({1}).").format(label, row.process_cost_status))
		issue = get_production_detail_issue(bulk, row)
		if issue:
			issues.append(f"{label}: {issue}")
	return issues


def get_production_detail_issue(bulk, row):
	work_order = new_work_order(bulk, row)
	if not row.production_detail or not work_order.requires_approved_production_detail():
		return None
	status = (
		attribute_db.get_value("YRP Item Production Detail", row.production_detail, "approval_status")
		or "Not Approved"
	)
	if status == "Approved":
		return None
	return _("Item Production Detail {0} is not Approved (status: {1}).").format(
		row.production_detail, status
	)


def create_documents(bulk):
	"""Create and submit every Work Order, then its Delivery Challan, in the caller's transaction."""
	work_orders = [(row, create_work_order(bulk, row)) for row in bulk.lots]
	for row, work_order in work_orders:
		row.db_set("work_order", work_order.name)
		if is_cut_panel_movement_required(work_order):
			row.db_set("row_status", DC_VIA_CUT_PANEL_MOVEMENT)
			continue
		challan = build_delivery_challan(bulk, work_order)
		challan.insert()
		row.db_set("delivery_challan", challan.name)
		if bulk.submit_delivery_challans:
			submit_delivery_challan(row, challan)
		row.db_set("row_status", DC_SUBMITTED if bulk.submit_delivery_challans else DC_DRAFT)


def submit_delivery_challan(row, challan):
	"""Submit the challan; a failure names the row's lot and rolls the whole bulk submit back."""
	message_count = len(frappe.local.message_log)
	try:
		challan.submit()
	except frappe.ValidationError as error:
		del frappe.local.message_log[message_count:]
		frappe.throw(
			_("Lot {0}: {1}").format(row.lot, str(error)),
			exc=type(error),
			title=_("Delivery Challan for Row {0} not submitted").format(row.idx),
		)


def create_work_order(bulk, row):
	work_order = create_calculated_work_order(bulk, row)
	work_order.submit()
	return work_order


def create_calculated_work_order(bulk, row):
	"""Insert a draft Work Order and run the row's stored Calculate input on it."""
	work_order = new_work_order(bulk, row)
	work_order.delivery_address_details = get_address_text(work_order.delivery_address)
	work_order.supplier_address_details = get_address_text(work_order.supplier_address)
	work_order.insert()
	data = frappe.parse_json(row.calc_input)
	if row.calc_kind == FABRIC:
		calculate_fabric_deliverables(
			work_order.name, data.get("rows"), source_process=data.get("source_process")
		)
	else:
		calculate_garment_work_order(work_order.name, data.get("rows"))
	return frappe.get_doc("YRP Work Order", work_order.name)


def get_address_text(address):
	return get_address_display(address) if address else ""


def is_cut_panel_movement_required(work_order):
	"""Bundle-tracked cut panels move only through a Cut Panel Movement."""
	rows = [row for row in work_order.deliverables if flt(row.pending_quantity) > 0]
	return not _bundle_tracking_disabled(work_order.lot) and has_cut_stage_items(rows, work_order.lot)


def build_delivery_challan(bulk, work_order):
	"""Unsaved Delivery Challan for every pending deliverable, issued from the source location."""
	defaults = get_delivery_challan_defaults(work_order.name)
	challan = frappe.new_doc("YRP Delivery Challan")
	for fieldname, value in defaults.items():
		if fieldname not in DELIVERY_CHALLAN_SKIPPED_DEFAULTS and challan.meta.has_field(fieldname):
			challan.set(fieldname, value)
	for row in defaults.get("items") or []:
		if flt(row.get("qty")) > 0:
			challan.append("items", row)
	challan.update(
		{
			"from_location": bulk.source_location,
			"from_warehouse": bulk.source_warehouse,
			"from_address": bulk.source_address,
			"from_address_details": get_address_text(bulk.source_address),
			"vehicle_no": bulk.vehicle_no,
			"supplier_document_no": bulk.supplier_document_no,
			"comments": bulk.comments,
		}
	)
	return challan


def cancel_documents(bulk):
	"""Cancel every Delivery Challan, then every Work Order; draft challans are deleted."""
	for row in bulk.lots:
		if not row.delivery_challan:
			continue
		challan = frappe.get_doc("YRP Delivery Challan", row.delivery_challan)
		if challan.docstatus == 1:
			challan.cancel()
		elif challan.docstatus == 0:
			row.db_set("delivery_challan", None)
			frappe.delete_doc("YRP Delivery Challan", challan.name)
	for row in bulk.lots:
		if row.work_order and frappe.db.get_value("YRP Work Order", row.work_order, "docstatus") == 1:
			frappe.get_doc("YRP Work Order", row.work_order).cancel()
