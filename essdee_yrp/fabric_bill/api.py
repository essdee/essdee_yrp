import frappe
from frappe import _

from essdee_yrp.fabric_bill import closing

DOCTYPE = "SD YRP Fabric Bill"
# /web roles that read bills and link Work Orders; bills are created and edited in /partner.
LINK_WORK_ORDER_ROLES = (
	"System Manager",
	"Merch User",
	"Merch Manager",
	"Merchandiser",
	"Purchase User",
	"Purchase Manager",
	"Store User",
	"Store Manager",
)
LIST_FIELDS = [
	"name",
	"process_name",
	"supplier",
	"supplier_name",
	"status",
	"work_order",
	"creation",
	"owner",
]


@frappe.whitelist()
def get_fabric_bills(status=None, search=None, start=0, page_length=20):
	"""Permitted bills, newest first, with their lots and image count."""
	filters = {"status": status} if status else {}
	or_filters = get_search_filters(search) if search else None
	page_length = int(page_length)
	rows = frappe.get_list(
		DOCTYPE,
		fields=LIST_FIELDS,
		filters=filters,
		or_filters=or_filters,
		order_by="creation desc",
		offset=int(start),
		limit=page_length + 1,
	)
	has_more = len(rows) > page_length
	rows = rows[:page_length]
	lots = get_child_values("SD YRP Fabric Bill Lot", "lot", rows)
	images = get_child_values("SD YRP Fabric Bill Image", "image", rows)
	for row in rows:
		row["lots"] = lots.get(row["name"], [])
		row["image_count"] = len(images.get(row["name"], []))
		row["thumbnail"] = next(iter(images.get(row["name"], [])), None)
	return {"rows": rows, "has_more": has_more}


def get_search_filters(search):
	"""Match the bill, process, supplier or any of its lots."""
	like = f"%{search}%"
	lot_bills = frappe.get_all(
		"SD YRP Fabric Bill Lot", filters={"lot": ["like", like], "parenttype": DOCTYPE}, pluck="parent"
	)
	filters = [[field, "like", like] for field in ("name", "process_name", "supplier", "supplier_name")]
	return filters + ([["name", "in", lot_bills]] if lot_bills else [])


def get_child_values(child_doctype, fieldname, rows):
	values = {}
	if not rows:
		return values
	for child in frappe.get_all(
		child_doctype,
		filters={"parent": ["in", [row["name"] for row in rows]], "parenttype": DOCTYPE},
		fields=["parent", fieldname],
		order_by="idx asc",
	):
		values.setdefault(child.parent, []).append(child[fieldname])
	return values


@frappe.whitelist()
def get_fabric_bill(name):
	bill = frappe.get_doc(DOCTYPE, name)
	bill.check_permission("read")
	return get_bill_payload(bill)


def get_bill_payload(bill):
	work_order_status = (
		frappe.db.get_value(closing.CLOSING_DOCTYPE, bill.work_order, "status") if bill.work_order else None
	)
	return {
		"name": bill.name,
		"lots": [row.lot for row in bill.lots],
		"process_name": bill.process_name,
		"supplier": bill.supplier,
		"supplier_name": bill.supplier_name,
		"comments": bill.comments,
		"status": bill.status,
		"work_order": bill.work_order,
		"work_order_status": work_order_status,
		"images": [row.image for row in bill.images],
		"creation": bill.creation,
		"modified": bill.modified,
		"owner": bill.owner,
		"can_write": bool(frappe.has_permission(DOCTYPE, "write", doc=bill)),
		"can_delete": bool(frappe.has_permission(DOCTYPE, "delete", doc=bill)),
		"can_link_work_order": bill.status == closing.UNCLOSED
		and bool(set(frappe.get_roles()) & set(LINK_WORK_ORDER_ROLES)),
	}


@frappe.whitelist(methods=["POST"])
def save_fabric_bill(name=None, lots=None, process_name=None, supplier=None, images=None, comments=None):
	"""Create a bill, or replace an editable one's values; `images` are uploaded file URLs."""
	values = {
		"process_name": process_name or None,
		"supplier": supplier or None,
		"comments": comments or None,
		"lots": [{"lot": lot} for lot in frappe.parse_json(lots or "[]")],
		"images": [{"image": image} for image in frappe.parse_json(images or "[]")],
	}
	if not name:
		return get_bill_payload(frappe.get_doc({"doctype": DOCTYPE, **values}).insert())
	bill = frappe.get_doc(DOCTYPE, name)
	bill.check_permission("write")
	bill.update(values)
	bill.save()
	return get_bill_payload(bill)


@frappe.whitelist(methods=["POST"])
def add_fabric_bill_images(name, images):
	"""Append uploaded image URLs to an Unclosed bill."""
	bill = frappe.get_doc(DOCTYPE, name)
	bill.check_permission("write")
	for image in frappe.parse_json(images or "[]"):
		bill.append("images", {"image": image})
	bill.save()
	return get_bill_payload(bill)


@frappe.whitelist(methods=["POST"])
def delete_fabric_bill(name):
	frappe.delete_doc(DOCTYPE, name)


@frappe.whitelist(methods=["POST"])
def link_work_order(fabric_bill, work_order):
	"""Link an existing Work Order; a submitted one closes the bill.

	/web staff only read bills, so their role plus read on both documents is the gate.
	"""
	frappe.only_for(LINK_WORK_ORDER_ROLES)
	bill = frappe.get_doc(DOCTYPE, fabric_bill)
	bill.check_permission("read")
	if not frappe.has_permission(closing.CLOSING_DOCTYPE, "read", doc=work_order):
		frappe.throw(
			_("Not permitted to read {0} {1}").format(_(closing.CLOSING_DOCTYPE), work_order),
			frappe.PermissionError,
		)
	closing.link_work_order(bill, work_order)
	return get_bill_payload(bill)


@frappe.whitelist(methods=["POST"])
def close_bill(fabric_bill):
	"""Close an Unclosed bill without a Work Order."""
	frappe.only_for(LINK_WORK_ORDER_ROLES)
	bill = frappe.get_doc(DOCTYPE, fabric_bill)
	bill.check_permission("read")
	closing.close_without_work_order(bill)
	return get_bill_payload(bill)


@frappe.whitelist()
@frappe.validate_and_sanitize_search_inputs
def search_work_orders(doctype, txt, searchfield, start, page_len, filters):
	"""Link query: open Work Orders for one of the bill's lots and its supplier."""
	bill = frappe.get_doc(DOCTYPE, (filters or {}).get("fabric_bill"))
	bill.check_permission("read")
	lots = [row.lot for row in bill.lots]
	if not lots or not bill.supplier:
		return []
	return frappe.get_list(
		closing.CLOSING_DOCTYPE,
		fields=["name", "lot", "process_name", "status"],
		filters={"lot": ["in", lots], "supplier": bill.supplier, "docstatus": ["<", 2]},
		or_filters=[[field, "like", f"%{txt}%"] for field in ("name", "lot", "process_name")]
		if txt
		else None,
		order_by="creation desc",
		offset=int(start),
		limit=int(page_len),
		as_list=True,
	)


@frappe.whitelist()
def get_work_order_defaults(fabric_bill):
	"""New Work Order values from a bill; a Work Order takes a single Lot, so the first one."""
	bill = frappe.get_doc(DOCTYPE, fabric_bill)
	bill.check_permission("read")
	return {
		"lot": bill.lots[0].lot if bill.lots else None,
		"process_name": bill.process_name,
		"supplier": bill.supplier,
	}
