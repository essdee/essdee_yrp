import frappe
from frappe import _

LINKED_FIELDS = (
	("production_order", "Production Order"),
	("item", "Item"),
	("production_detail", "Item Production Detail"),
)


@frappe.whitelist()
@frappe.validate_and_sanitize_search_inputs
def get_unlinked_lots(doctype, txt, searchfield, start, page_len, filters):
	"""Lots with no Production Order, Item or Item Production Detail."""
	return frappe.db.sql(
		"""
			SELECT name FROM `tabSD YRP Lot`
			WHERE COALESCE(production_order, '') = ''
			  AND COALESCE(item, '') = ''
			  AND COALESCE(production_detail, '') = ''
			  AND (name LIKE %(txt)s OR lot_name LIKE %(txt)s)
			ORDER BY modified DESC
			LIMIT %(start)s, %(page_len)s
		""",
		{"txt": f"%{txt or ''}%", "start": int(start or 0), "page_len": int(page_len or 20)},
	)


def validate_lot_is_unlinked(lot):
	linked = [f"{_(label)} {lot.get(fieldname)}" for fieldname, label in LINKED_FIELDS if lot.get(fieldname)]
	if linked:
		frappe.throw(
			_(
				"Lot {0} is already linked to {1}. Only a Lot without a Production Order, Item and Item Production Detail can be linked."
			).format(lot.name, ", ".join(linked))
		)
