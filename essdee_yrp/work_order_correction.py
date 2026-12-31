import frappe
from frappe import _
from frappe.utils import cint, today
from yrp.stock.work_order_correction import (
	CORRECTION_DOCTYPE,
	_delivered_correction_rows,
	write_off_correction_stock,
)

WORK_ORDER_HEADER_FIELDS = (
	"process_name",
	"item",
	"production_detail",
	"supplier",
	"delivery_location",
	"wo_date",
	"supplier_address",
	"delivery_address",
)


def is_correction_supported(work_order) -> bool:
	"""Corrections need a submitted, open Work Order."""
	return cint(work_order.docstatus) == 1 and work_order.get("open_status") == "Open"


def can_create_correction(work_order) -> bool:
	return bool(
		is_correction_supported(work_order)
		and frappe.has_permission("YRP Work Order", "write", doc=work_order)
		and frappe.has_permission(CORRECTION_DOCTYPE, "create")
		and frappe.has_permission(CORRECTION_DOCTYPE, "submit")
	)


@frappe.whitelist()
def get_work_order_correction_context(work_order: str) -> dict:
	"""Popup context: whether a correction can be created. Any Item may be added."""
	doc = frappe.get_doc("YRP Work Order", work_order)
	doc.check_permission("read")
	return {"can_create": can_create_correction(doc)}


@frappe.whitelist(methods=["POST"])
def create_work_order_correction(
	work_order: str,
	deliverable_details=None,
	receivable_details=None,
	reason: str | None = None,
) -> str:
	"""Create and submit a Work Order Correction from grouped deliverable/receivable rows."""
	doc = frappe.get_doc("YRP Work Order", work_order)
	doc.check_permission("write")
	if not is_correction_supported(doc):
		frappe.throw(
			_("Work Order {0} must be submitted and open.").format(frappe.bold(doc.name))
		)
	correction = frappe.new_doc(CORRECTION_DOCTYPE)
	correction.update({fieldname: doc.get(fieldname) for fieldname in WORK_ORDER_HEADER_FIELDS})
	correction.update({"work_order": doc.name, "correction_date": today(), "reason": reason})
	correction.deliverable_details = frappe.as_json(_grouped_rows(deliverable_details))
	correction.receivable_details = frappe.as_json(_grouped_rows(receivable_details))
	correction.insert()
	correction.submit()
	return correction.name


def _grouped_rows(value) -> list:
	groups = frappe.parse_json(value) if isinstance(value, str) else value
	if groups is None:
		return []
	if not isinstance(groups, list):
		frappe.throw(_("Correction rows must be a grouped item list."))
	return groups
