import re

import frappe
from frappe import _
from frappe.contacts.doctype.address.address import get_address_display
from frappe.model.workflow import get_workflow
from frappe.utils import cint, flt, strip_html
from yrp.yrp.doctype.yrp_delivery_challan.yrp_delivery_challan import _get_warehouse_for_supplier

from essdee_yrp.bulk_work_order.process_cost import get_actions_for_process_cost, get_allowed_actions
from essdee_yrp.cutting.movement import get_location_address
from essdee_yrp.web_common import assert_expected_modified, parse_mapping, permission_flags

DOCTYPE = "SD YRP Bulk Work Order"
HEADER_FIELDS = (
	"wo_date",
	"supplier",
	"supplier_address",
	"process_name",
	"source_location",
	"source_warehouse",
	"source_address",
	"planned_start_date",
	"planned_end_date",
	"expected_delivery_date",
	"submit_delivery_challans",
	"vehicle_no",
	"supplier_document_no",
	"comments",
)
ROW_INPUT_FIELDS = ("name", "lot", "item", "production_detail", "calc_input")
ROW_FIELDS = (
	*ROW_INPUT_FIELDS,
	"idx",
	"calc_kind",
	"calc_summary",
	"planned_quantity",
	"process_cost",
	"process_cost_status",
	"work_order",
	"delivery_challan",
	"row_status",
)
ROW_RESULT_FIELDS = ("work_order", "delivery_challan", "row_status")


def get_bulk_work_order_section():
	"""Department card capability for Bulk Work Orders, or None when the user cannot read them."""
	flags = permission_flags(DOCTYPE, ("read", "create"))
	return {"label": _("Bulk Work Orders"), "doctype": DOCTYPE, **flags} if flags["can_read"] else None


@frappe.whitelist()
def get_bulk_work_order_editor(name=None):
	if name:
		doc = frappe.get_doc(DOCTYPE, name)
		doc.check_permission("read")
	else:
		frappe.has_permission(DOCTYPE, ptype="create", throw=True)
		doc = frappe.new_doc(DOCTYPE)
	return serialize_bulk_work_order(doc)


@frappe.whitelist(methods=["POST"])
def save_bulk_work_order(values, name=None, submit=0, expected_modified=None):
	"""Save the header and lot rows through the doctype controller, then submit when asked."""
	values = parse_mapping(values, _("Bulk Work Order values"))
	if name:
		doc = frappe.get_doc(DOCTYPE, name)
		doc.check_permission("write")
		assert_expected_modified(doc, expected_modified)
		if doc.docstatus != 0:
			frappe.throw(_("Only a Draft Bulk Work Order can be edited."))
	else:
		frappe.has_permission(DOCTYPE, ptype="create", throw=True)
		doc = frappe.new_doc(DOCTYPE)
	doc.update({fieldname: values.get(fieldname) for fieldname in HEADER_FIELDS if fieldname in values})
	if "lots" in values:
		doc.set("lots", [get_row_input(row) for row in values.get("lots") or []])
	doc.save() if name else doc.insert()
	if cint(submit):
		doc.check_permission("submit")
		doc.submit()
	return serialize_bulk_work_order(doc)


@frappe.whitelist(methods=["POST"])
def amend_bulk_work_order(name):
	"""New Draft copied from a Cancelled Bulk Work Order, without the created documents."""
	doc = frappe.get_doc(DOCTYPE, name)
	doc.check_permission("amend")
	if doc.docstatus != 2:
		frappe.throw(_("Only a Cancelled Bulk Work Order can be amended."))
	amended = frappe.copy_doc(doc)
	amended.amended_from = doc.name
	for row in amended.lots:
		row.update(dict.fromkeys(ROW_RESULT_FIELDS))
	amended.insert()
	return {"name": amended.name}


@frappe.whitelist()
def get_location_defaults(location):
	"""Default address and warehouse a Bulk Work Order derives for a Supplier location."""
	frappe.has_permission(DOCTYPE, ptype="read", throw=True)
	address = get_location_address(location) if location else None
	return {
		"address": address,
		"address_display": get_address_text(address),
		"warehouse": _get_warehouse_for_supplier(location),
	}


def get_row_input(row):
	row = parse_mapping(row, _("Lot row"))
	values = {fieldname: row.get(fieldname) for fieldname in ROW_INPUT_FIELDS if row.get(fieldname)}
	if isinstance(values.get("calc_input"), dict | list):
		values["calc_input"] = frappe.as_json(values["calc_input"])
	return values


def serialize_bulk_work_order(doc):
	return {
		"name": doc.name if not doc.is_new() else "",
		"modified": str(doc.modified or ""),
		"docstatus": doc.docstatus,
		"status": doc.status or "Draft",
		"amended_from": doc.amended_from,
		"values": {fieldname: doc.get(fieldname) for fieldname in HEADER_FIELDS},
		"display": get_header_display(doc),
		"lots": [serialize_row(doc, row) for row in doc.lots],
		"permissions": get_permissions(doc),
	}


def get_header_display(doc):
	return {
		"supplier_name": get_supplier_name(doc.supplier),
		"source_location_name": get_supplier_name(doc.source_location),
		"source_address": get_address_text(doc.source_address),
	}


def get_supplier_name(supplier):
	return frappe.db.get_value("Supplier", supplier, "supplier_name") if supplier else ""


def get_address_text(address):
	"""Plain-text address, one line per address line."""
	if not address:
		return ""
	lines = re.split(r"<br\s*/?>", get_address_display(address) or "")
	return "\n".join(line for line in (strip_html(line).strip() for line in lines) if line)


def serialize_row(doc, row):
	values = {fieldname: row.get(fieldname) for fieldname in ROW_FIELDS}
	values["item_name"] = frappe.db.get_value("Item", row.item, "item_name") if row.item else ""
	values["process_cost_detail"] = get_process_cost_detail(row.process_cost)
	values["process_cost_actions"] = (
		get_allowed_actions(row.process_cost)
		if doc.docstatus == 0 and row.process_cost and row.process_cost_status == "Pending"
		else []
	)
	values["delivery_challan_status"] = get_delivery_challan_status(row.delivery_challan)
	return values


def get_process_cost_detail(name):
	if not name:
		return None
	detail = frappe.db.get_value(
		"YRP Process Cost",
		name,
		["name", "workflow_state", "from_date", "to_date", "approved_by", "modified"],
		as_dict=True,
	)
	prices = frappe.get_all(
		"YRP Process Cost Value", filters={"parent": name, "parenttype": "YRP Process Cost"}, pluck="price"
	)
	detail.update(
		modified=str(detail.modified),
		min_price=flt(min(prices)) if prices else 0,
		max_price=flt(max(prices)) if prices else 0,
	)
	return detail


def get_delivery_challan_status(name):
	if not name:
		return ""
	docstatus = frappe.db.get_value("YRP Delivery Challan", name, "docstatus")
	return {0: "Draft", 1: "Submitted", 2: "Cancelled"}.get(docstatus, "")


def get_permissions(doc):
	if doc.is_new():
		return {"can_create": bool(frappe.has_permission(DOCTYPE, ptype="create")), "can_submit": False}
	flags = permission_flags(DOCTYPE, ("write", "submit", "cancel", "amend", "create"), doc)
	return {
		"can_create": flags["can_create"],
		"can_write": flags["can_write"] and doc.docstatus == 0,
		"can_submit": flags["can_submit"] and doc.docstatus == 0,
		"can_cancel": flags["can_cancel"] and doc.docstatus == 1,
		"can_amend": flags["can_amend"] and doc.docstatus == 2,
	}


@frappe.whitelist()
def get_new_process_cost_actions(values):
	"""Workflow actions the current user could apply to a Process Cost they create with these values."""
	process_cost = frappe.new_doc("YRP Process Cost")
	process_cost.update(parse_mapping(values, "Process Cost"))
	process_cost.owner = frappe.session.user
	process_cost.workflow_state = get_workflow("YRP Process Cost").states[0].state
	process_cost.set("__islocal", 0)
	return get_actions_for_process_cost(process_cost)


@frappe.whitelist()
def get_bulk_work_order_lots(name):
	"""Lot numbers of a Bulk Work Order, in row order."""
	frappe.has_permission(DOCTYPE, "read", doc=name, throw=True)
	return frappe.get_all(
		"SD YRP Bulk Work Order Lot", filters={"parent": name, "parenttype": DOCTYPE}, pluck="lot", order_by="idx"
	)
