"""Draft DC and GRN a Finishing Plan create dialog keeps when submit fails, and its prefill."""

import frappe
from frappe.utils import cstr, flt
from yrp.attribute_links import value as attribute_value
from yrp.utils import get_variant_attr_details

from essdee_yrp.finishing import source_entries, views

DELIVERY_CHALLAN = "YRP Delivery Challan"
GOODS_RECEIVED_NOTE = "YRP Goods Received Note"


def save_draft_then_submit(doc):
	"""Commit the draft before submit so a failed submit rolls back only the submit."""
	doc.save()
	frappe.db.commit()  # nosemgrep
	doc.submit()
	return doc.name


def get_draft_delivery_challans(work_order, lot):
	return frappe.get_all(
		DELIVERY_CHALLAN,
		filters={"work_order": work_order, "lot": lot, "from_finishing": 1, "docstatus": 0},
		fields=["name", "finishing_source_entry"],
		order_by="creation desc",
	)


def get_draft_delivery_challan(work_order, lot, source_entry=None):
	"""Latest draft Finishing DC of the plan for ``source_entry`` (none for the plain Create DC)."""
	for row in get_draft_delivery_challans(work_order, lot):
		if cstr(row.finishing_source_entry) == cstr(source_entry):
			return frappe.get_doc(DELIVERY_CHALLAN, row.name)
	return None


def get_draft_grn(work_order, lot):
	"""Latest draft packing GRN made by the plan's Create GRN."""
	name = frappe.db.get_value(
		GOODS_RECEIVED_NOTE,
		{
			"against": "YRP Work Order",
			"against_id": work_order,
			"lot": lot,
			"from_finishing": 1,
			"includes_packing": 1,
			"is_return": 0,
			"docstatus": 0,
		},
		"name",
		order_by="creation desc",
	)
	return frappe.get_doc(GOODS_RECEIVED_NOTE, name) if name else None


def get_delivery_challan_type(delivery_challan):
	if delivery_challan.get("loose_piece_dc"):
		return "return_qty"
	if delivery_challan.get("pack_piece_dc"):
		return "pack_return"
	return "balance"


def get_delivery_challan_prefills(doc) -> list[dict]:
	"""Each draft Finishing DC of the plan in the Create DC matrix shape."""
	context = views.get_ipd_context(doc)
	result = []
	for row in get_draft_delivery_challans(doc.work_order, doc.lot):
		challan = frappe.get_doc(DELIVERY_CHALLAN, row.name)
		items = [
			frappe._dict(item=item.item_variant, qty=item.qty, set_combination=item.set_combination)
			for item in challan.get("items") or []
		]
		result.append(
			{
				"name": challan.name,
				"source_entry": cstr(challan.finishing_source_entry),
				"from_location": challan.from_location,
				"actual_date": cstr(challan.actual_date),
				"selected_type": get_delivery_challan_type(challan),
				"quantities": source_entries.get_entry_quantities(doc, items, context),
			}
		)
	return result


def get_grn_prefill(doc):
	"""The plan's draft packing GRN as Create GRN dialog values, or None."""
	grn = get_draft_grn(doc.work_order, doc.lot)
	if not grn:
		return None
	size_attribute = frappe.db.get_value(
		"YRP Item Production Detail", doc.production_detail, "primary_item_attribute"
	)
	quantities = {}
	for item in grn.get("items") or []:
		size = attribute_value(get_variant_attr_details(item.item_variant).get(size_attribute))
		quantities[size] = flt(quantities.get(size)) + flt(item.quantity)
	return {
		"name": grn.name,
		"delivery_location": grn.delivery_location,
		"actual_date": cstr(grn.actual_date),
		"quantities": quantities,
		"packing_batches": [
			{
				"colour": attribute_value(batch.colour),
				"box_quantity": flt(batch.box_quantity),
				"ratio": frappe.parse_json(batch.ratio_json or "{}"),
			}
			for batch in grn.get("packing_batches") or []
		],
	}


@frappe.whitelist()
def get_entry_prefills(name: str) -> dict:
	"""Draft DC and GRN prefills for the Desk Create DC / Create GRN dialogs."""
	doc = frappe.get_doc("SD YRP Finishing Plan", name)
	doc.check_permission("read")
	return {"delivery_challans": get_delivery_challan_prefills(doc), "grn": get_grn_prefill(doc)}
