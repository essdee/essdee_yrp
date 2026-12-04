import frappe
from frappe import _
from frappe.utils import cint, nowdate

from essdee_yrp.web_common import assert_expected_modified, parse_mapping, permission_flags
from essdee_yrp.wo_assignment import grid, process_cost, work_orders

DOCTYPE = work_orders.ASSIGNMENT
PERMISSIONS = ("read", "write", "create", "submit", "cancel", "delete")
RECORD_FIELDS = (
	"name",
	"assignment_date",
	"process_name",
	"supplier",
	"status",
	"docstatus",
	"modified",
	"owner",
	"total_quantity",
	"uom",
	"calc_kind",
	"amended_from",
)
LINE_FIELDS = (
	"name",
	"lot",
	"item",
	"production_detail",
	"quantity",
	"rate",
	"process_cost",
	"line_status",
	"work_order",
	"bulk_work_order",
	"closed_by",
	"closed_on",
	"close_reason",
)
DOCSTATUS_LABELS = {0: "Draft", 1: "Submitted", 2: "Cancelled"}
TRACKER_LIMIT = 500


def can_close():
	role = frappe.db.get_single_value("SD YRP MRP Settings", "merchandising_manager_role")
	return bool(role and role in frappe.get_roles())


def get_pending_lines():
	"""Lines of submitted assignments still waiting for a submitted Work Order."""
	return frappe.db.sql(
		"""SELECT COUNT(*) FROM `tabSD YRP Work Order Assignment Lot` line
		JOIN `tabSD YRP Work Order Assignment` parent ON parent.name = line.parent
		WHERE parent.docstatus = 1 AND line.line_status != %s""",
		grid.CLOSED,
	)[0][0]


def get_section():
	"""Merch PD launcher card: permission flags and the pending line count."""
	flags = permission_flags(DOCTYPE, ("read", "create"))
	return {
		"label": _("Work Order Assignment"),
		**flags,
		"pending": get_pending_lines() if flags["can_read"] else 0,
	}


def docstatus_label(doctype, name):
	return DOCSTATUS_LABELS.get(frappe.db.get_value(doctype, name, "docstatus")) if name else None


def serialize_line(doc, line):
	row = {fieldname: line.get(fieldname) for fieldname in LINE_FIELDS}
	row["lot_item"] = frappe.db.get_value("SD YRP Lot", line.lot, "item")
	row["work_order_status"] = docstatus_label("YRP Work Order", line.work_order)
	row["bulk_work_order_status"] = docstatus_label(work_orders.BULK_WORK_ORDER, line.bulk_work_order)
	row["cells"] = [
		{**grid.cell_fields(item), "key": grid.cell_key(item.as_dict()), "quantity": item.quantity}
		for item in doc.items
		if item.lot_row == line.name
	]
	return row


def get_activity(doc):
	comments = frappe.get_all(
		"Comment",
		filters={"reference_doctype": DOCTYPE, "reference_name": doc.name, "comment_type": "Info"},
		fields=["content", "creation", "owner"],
		order_by="creation asc",
	)
	entries = [
		{"text": _("Created by {0}").format(frappe.utils.get_fullname(doc.owner)), "when": doc.creation}
	]
	return entries + [
		{"text": frappe.utils.strip_html(row.content), "when": row.creation} for row in comments
	]


def serialize(doc):
	record = {fieldname: doc.get(fieldname) for fieldname in RECORD_FIELDS}
	record["owner_name"] = frappe.utils.get_fullname(doc.owner)
	return {
		"record": record,
		"lots": [serialize_line(doc, line) for line in doc.lots],
		"permissions": permission_flags(DOCTYPE, PERMISSIONS, doc),
		"can_close": can_close(),
		"activity": get_activity(doc) if doc.name and not doc.is_new() else [],
	}


def load(name, permission, expected_modified=None, check_modified=True):
	doc = frappe.get_doc(DOCTYPE, name)
	doc.check_permission(permission)
	if check_modified:
		assert_expected_modified(doc, expected_modified)
	return doc


def check_access():
	if not (frappe.has_permission(DOCTYPE, ptype="create") or frappe.has_permission(DOCTYPE, ptype="read")):
		frappe.throw(_("You do not have permission to assign Work Orders."), frappe.PermissionError)


def assignment_values(values):
	values = parse_mapping(values, _("Work Order Assignment values"))
	lots, items = [], []
	for row in values.get("lots") or []:
		key = {fieldname: row.get(fieldname) for fieldname in ("lot", "item", "production_detail")}
		lots.append({**key, "rate": row.get("rate")})
		items += [
			{**key, **grid.cell_fields(cell), "quantity": cell.get("quantity")}
			for cell in row.get("cells") or []
		]
	header = {fieldname: values.get(fieldname) for fieldname in ("process_name", "supplier")}
	return {
		**header,
		"assignment_date": values.get("assignment_date") or nowdate(),
		"lots": lots,
		"items": items,
	}


@frappe.whitelist()
def get_list_capabilities():
	return permission_flags(DOCTYPE, ("read", "create"))


@frappe.whitelist()
def get_tracker(filters=None):
	"""Assignments (latest first) with their lot lines; tabs and counts are worked out by the page."""
	frappe.has_permission(DOCTYPE, ptype="read", throw=True)
	filters = parse_mapping(filters or {}, _("Filters"))
	conditions = []
	for fieldname in ("supplier", "process_name"):
		if filters.get(fieldname):
			conditions.append([fieldname, "=", filters[fieldname]])
	if filters.get("lot"):
		conditions.append(["SD YRP Work Order Assignment Lot", "lot", "=", filters["lot"]])
	names = frappe.get_list(
		DOCTYPE,
		filters=conditions,
		pluck="name",
		order_by="creation desc",
		limit=TRACKER_LIMIT,
		distinct=True,
	)
	fields = [
		"name",
		"assignment_date",
		"process_name",
		"supplier",
		"status",
		"docstatus",
		"total_quantity",
		"uom",
		"owner",
	]
	rows = (
		frappe.get_all(DOCTYPE, filters={"name": ["in", names]}, fields=fields, order_by="creation desc")
		if names
		else []
	)
	lines = (
		frappe.get_all(
			work_orders.ASSIGNMENT_LOT,
			filters={"parent": ["in", names], "parenttype": DOCTYPE},
			fields=["parent", "lot", "item", "line_status", "idx"],
			order_by="idx asc",
		)
		if names
		else []
	)
	for row in rows:
		row["lines"] = [line for line in lines if line.parent == row.name]
	return {"rows": rows}


@frappe.whitelist()
def get_defaults():
	frappe.has_permission(DOCTYPE, ptype="create", throw=True)
	return {"assignment_date": nowdate(), "permissions": permission_flags(DOCTYPE, PERMISSIONS)}


@frappe.whitelist()
def get_workspace(name):
	return serialize(load(name, "read", check_modified=False))


@frappe.whitelist()
def get_lot_grid(lot, process_name, name=None, supplier=None, assignment_date=None):
	"""The Lot's cells, each cloth with the rate its Work Order would fetch for this supplier."""
	check_access()
	frappe.get_doc("SD YRP Lot", lot).check_permission("read")
	result = grid.get_lot_grid(lot, process_name, name)
	header = frappe._dict(process_name=process_name, supplier=supplier, wo_date=assignment_date)
	for fabric in result["fabrics"]:
		fabric.update(process_cost.get_rate_source(header, lot, fabric["item"], fabric["production_detail"]))
	return result


@frappe.whitelist(methods=["POST"])
def save_assignment(values, name=None, expected_modified=None, submit=0):
	values = assignment_values(values)
	if name:
		doc = load(name, "write", expected_modified)
		if doc.docstatus != 0:
			frappe.throw(_("Only a Draft Work Order Assignment can be edited."))
		doc.update(values)
		doc.save()
	else:
		frappe.has_permission(DOCTYPE, ptype="create", throw=True)
		doc = frappe.get_doc({"doctype": DOCTYPE, **values})
		doc.insert()
	if cint(submit):
		doc.check_permission("submit")
		doc.submit()
	return serialize(doc)


@frappe.whitelist(methods=["POST"])
def submit_assignment(name, expected_modified):
	doc = load(name, "submit", expected_modified)
	doc.submit()
	return serialize(doc)


@frappe.whitelist(methods=["POST"])
def cancel_assignment(name, expected_modified):
	doc = load(name, "cancel", expected_modified)
	doc.cancel()
	return serialize(doc)


@frappe.whitelist(methods=["POST"])
def delete_assignment(name, expected_modified):
	doc = load(name, "delete", expected_modified)
	if doc.docstatus != 0:
		frappe.throw(_("Only a Draft Work Order Assignment can be deleted."))
	frappe.delete_doc(DOCTYPE, name)
	return {"deleted": True, "name": name}


@frappe.whitelist(methods=["POST"])
def create_work_order(name, lot_row, values):
	created = work_orders.create_work_order(name, lot_row, values)
	return {**serialize(frappe.get_doc(DOCTYPE, name)), "created": created}


@frappe.whitelist(methods=["POST"])
def create_bulk_work_order(name, values):
	created = work_orders.create_bulk_work_order(name, values)
	return {**serialize(frappe.get_doc(DOCTYPE, name)), "created": created}


@frappe.whitelist(methods=["POST"])
def close_lines(name, lot_rows, reason):
	lot_rows = frappe.parse_json(lot_rows) if isinstance(lot_rows, str) else lot_rows
	work_orders.close_lines(name, lot_rows, reason)
	return serialize(frappe.get_doc(DOCTYPE, name))
