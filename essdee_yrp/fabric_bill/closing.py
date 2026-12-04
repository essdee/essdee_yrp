import frappe
from frappe import _

# The document whose submit closes a Fabric Bill. To close on a DC or GRN instead,
# point the doc_events in hooks.py at close_bills/reopen_bills for that doctype.
CLOSING_DOCTYPE = "YRP Work Order"
UNCLOSED = "Unclosed"
CLOSED = "Closed"


def link_work_order(bill, work_order):
	"""Link `work_order` to an Unclosed `bill`; a submitted Work Order closes it at once."""
	if bill.status == CLOSED:
		frappe.throw(
			_("Fabric Bill {0} is Closed and cannot be linked to another Work Order.").format(bill.name)
		)
	docstatus = frappe.db.get_value(CLOSING_DOCTYPE, work_order, "docstatus")
	if docstatus is None:
		frappe.throw(
			_("{0} {1} does not exist.").format(_(CLOSING_DOCTYPE), work_order), frappe.DoesNotExistError
		)
	if docstatus == 2:
		frappe.throw(_("{0} {1} is cancelled and cannot be linked.").format(_(CLOSING_DOCTYPE), work_order))
	validate_work_order_match(bill, work_order)
	bill.db_set({"work_order": work_order, "status": CLOSED if docstatus == 1 else UNCLOSED})


def close_without_work_order(bill):
	"""Close an Unclosed bill by hand; a versioned save records who closed it."""
	if bill.status == CLOSED:
		frappe.throw(_("Fabric Bill {0} is already Closed.").format(bill.name))
	bill.status = CLOSED
	bill.flags.system_update = True
	bill.flags.ignore_permissions = True
	bill.save(ignore_version=False)


def validate_work_order_match(bill, work_order):
	"""A linked Work Order must be for one of the bill's lots and for its supplier."""
	lot, supplier = frappe.db.get_value(CLOSING_DOCTYPE, work_order, ["lot", "supplier"])
	if lot not in [row.lot for row in bill.lots] or supplier != bill.supplier:
		frappe.throw(
			_(
				"{0} {1} (Lot {2}, Supplier {3}) does not match the lots and supplier of Fabric Bill {4}."
			).format(_(CLOSING_DOCTYPE), work_order, lot or "-", supplier or "-", bill.name)
		)


def close_bills(doc, method=None):
	"""Close the Unclosed bills linked to the submitted `doc`."""
	for name in frappe.get_all(
		"SD YRP Fabric Bill", filters={"work_order": doc.name, "status": UNCLOSED}, pluck="name"
	):
		frappe.get_doc("SD YRP Fabric Bill", name).db_set("status", CLOSED)


def reopen_bills(doc, method=None):
	"""Unlink the bills of a cancelled `doc` and set them back to Unclosed; the user links again."""
	for name in frappe.get_all("SD YRP Fabric Bill", filters={"work_order": doc.name}, pluck="name"):
		frappe.get_doc("SD YRP Fabric Bill", name).db_set({"status": UNCLOSED, "work_order": None})
