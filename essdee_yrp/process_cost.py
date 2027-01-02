"""Essdee Lot/IPD adapters for the base YRP Process Cost DocType."""

import frappe
from frappe import _
from frappe.utils import getdate
from yrp import attribute_links as attribute_db
from yrp.attribute_links import value as _attribute_value
from yrp.attribute_values import get_mapping_document
from yrp.utils import update_if_string_instance
from yrp.yrp.doctype.yrp_process_cost import yrp_process_cost as base_process_cost

from essdee_yrp.folding_lot import is_folding_lot

LOT_OPTIONAL_FIELD = "sd_yrp_lot_not_mandatory_for_process_cost"


@frappe.whitelist()
@frappe.validate_and_sanitize_search_inputs
def get_item_attributes(doctype, txt, searchfield, start, page_len, filters):
	if doctype != "Item Attribute":
		return []
	filters = frappe._dict(filters or {})
	if not filters.item or not filters.lot or not filters.process:
		return []
	_check_process_cost_permissions(
		item=filters.item,
		lot=filters.lot,
		process_name=filters.process,
	)

	ipd_name = _resolve_ipd_name(filters.item, filters.lot, filters.process)
	if not ipd_name and is_folding_lot(filters.lot):
		return base_process_cost.get_item_attributes(doctype, txt, searchfield, start, page_len, filters)
	if not ipd_name:
		return []
	frappe.has_permission("YRP Item Production Detail", "read", doc=ipd_name, throw=True)
	ipd = frappe.get_cached_doc("YRP Item Production Detail", ipd_name)
	process_name = filters.process
	attributes = []
	if ipd.get("is_cloth_item"):
		attributes = [row.attribute for row in ipd.get("item_attributes") or []]
	elif ipd.cutting_process == process_name:
		attributes = [ipd.stiching_attribute, ipd.packing_attribute]
	elif ipd.stiching_process == process_name:
		attributes = [ipd.packing_attribute, ipd.primary_item_attribute]
		if ipd.is_set_item:
			attributes.append(ipd.set_item_attribute)
	elif ipd.packing_process == process_name:
		attributes = [ipd.primary_item_attribute]
	elif not frappe.db.get_value("YRP Process", process_name, "is_group"):
		for row in ipd.get("ipd_processes") or []:
			if row.process_name != process_name:
				continue
			stage = _attribute_value(row.get("in_stage")) or row.get("stage")
			if stage == _attribute_value(ipd.stiching_in_stage):
				attributes = [ipd.stiching_attribute, ipd.packing_attribute]
			elif stage == _attribute_value(ipd.stiching_out_stage):
				attributes = [ipd.packing_attribute, ipd.primary_item_attribute]
			else:
				attributes = [ipd.primary_item_attribute]
			break
	else:
		item = frappe.get_cached_doc("Item", filters.item)
		attributes = [row.attribute for row in item.get("attributes") or []]

	seen = {ipd.get("dependent_attribute")}
	return [
		[attribute]
		for attribute in attributes
		if attribute
		and attribute not in seen
		and not seen.add(attribute)
		and (not txt or txt.lower() in attribute.lower())
	]


@frappe.whitelist()
def get_pc_attribute_values(
	item=None,
	attribute=None,
	lot=None,
	process_name=None,
	for_link=0,
):
	"""Return IPD-mapped values for the selected Lot and process.

	Base YRP also invokes this endpoint from its generic form handler with only
	``item`` and ``attribute``. Returning ``None`` for that generic invocation
	prevents it from racing and replacing the Lot-specific rows populated by the
	Essdee Desk handler.
	"""
	if not lot:
		return None
	if not attribute:
		return []
	_check_process_cost_permissions(item=item, lot=lot, process_name=process_name)

	ipd_name = _resolve_ipd_name(item, lot, process_name)
	if not ipd_name and is_folding_lot(lot):
		return get_folding_lot_attribute_values(item, attribute, for_link)
	if not ipd_name:
		frappe.throw(_("Item {0} has no Item Production Detail in Lot {1}.").format(item, lot))
	frappe.has_permission("YRP Item Production Detail", "read", doc=ipd_name, throw=True)
	ipd = frappe.get_cached_doc("YRP Item Production Detail", ipd_name)
	mapping = next(
		(
			row.mapping
			for row in (ipd.get("item_attributes") or [])
			if row.attribute == attribute and row.mapping
		),
		None,
	)
	if not mapping:
		mapping = frappe.db.get_value(
			"YRP Item Item Attribute",
			{
				"parent": ipd_name,
				"parenttype": "YRP Item Production Detail",
				"attribute": attribute,
			},
			"mapping",
		)
	if not mapping:
		return []

	values = []
	if attribute == ipd.stiching_attribute and process_name != ipd.cutting_process:
		embellishments = update_if_string_instance(ipd.get("emblishment_details_json")) or {}
		for panel in embellishments.get(process_name, {}) or {}:
			values.append(panel)
	else:
		mapping_doc = get_mapping_document(mapping, cached=True)
		values = [_attribute_value(row.attribute_value) for row in mapping_doc.get("values") or []]

	return [
		{
			"attribute_value": attribute_db.link(value, attribute) if frappe.utils.cint(for_link) else value,
			"price": 0,
			"min_order_qty": 0,
		}
		for value in dict.fromkeys(value for value in values if value)
	]


def get_folding_lot_attribute_values(item, attribute, for_link=0):
	"""Values mapped on the Item; an Item attribute without mapped values allows all of them."""
	rows = base_process_cost.get_pc_attribute_values(item, attribute, for_link)
	if rows or not item:
		return rows
	if attribute not in [row.attribute for row in frappe.get_cached_doc("Item", item).attributes]:
		return []
	values = frappe.get_all(
		attribute_db.MASTER,
		filters={"attribute_name": attribute},
		pluck="name" if frappe.utils.cint(for_link) else "attribute_value",
		order_by="attribute_value",
	)
	return [{"attribute_value": value, "price": 0, "min_order_qty": 0} for value in values]


def _check_process_cost_permissions(*, item=None, lot=None, process_name=None):
	frappe.has_permission("YRP Process Cost", "read", throw=True)
	for doctype, name in (
		("Item", item),
		("SD YRP Lot", lot),
		("YRP Process", process_name),
	):
		if name:
			frappe.has_permission(doctype, "read", doc=name, throw=True)


def _resolve_ipd_name(item, lot, process_name=None):
	"""IPD of the chosen (else the Lot) Item: the Lot IPD for the Lot Item, else its Lot fabric IPD."""
	if not lot:
		return None
	lot_item = attribute_db.get_value("SD YRP Lot", lot, "item")
	if not item or item == lot_item:
		return attribute_db.get_value("SD YRP Lot", lot, "production_detail")
	fabric_ipds = set(
		frappe.get_all(
			"SD YRP Lot Fabric Detail",
			filters={"parent": lot, "parenttype": "SD YRP Lot", "cloth_item": item},
			pluck="production_detail",
		)
	) - {None, ""}
	if len(fabric_ipds) > 1 and process_name:
		from essdee_yrp.api.work_order import _get_work_order_selection_context

		context = _get_work_order_selection_context(lot, process_name, check_permission=False)
		fabric_ipds = {row["production_detail"] for row in context["options"] if row["item"] == item}
	return fabric_ipds.pop() if len(fabric_ipds) == 1 else None


def get_lot_item_options(lot):
	"""Items a Lot's Process Cost may price: the Lot Item and its fabric Items; None allows any enabled Item."""
	if not lot or is_folding_lot(lot):
		return None
	lot_item = attribute_db.get_value("SD YRP Lot", lot, "item")
	fabric_items = frappe.get_all(
		"SD YRP Lot Fabric Detail",
		filters={"parent": lot, "parenttype": "SD YRP Lot"},
		pluck="cloth_item",
		order_by="idx",
	)
	return list(dict.fromkeys(item for item in [lot_item, *fabric_items] if item))


@frappe.whitelist()
@frappe.validate_and_sanitize_search_inputs
def get_lot_items(doctype, txt, searchfield, start, page_len, filters):
	"""Desk Item picker: the Lot Item and the Lot's fabric Items (any enabled Item on a Folding Lot)."""
	lot = frappe._dict(filters or {}).lot
	if lot:
		frappe.has_permission("SD YRP Lot", "read", doc=lot, throw=True)
	item_filters = {"disabled": 0}
	options = get_lot_item_options(lot)
	if options is not None:
		item_filters["name"] = ["in", options]
	like = f"%{txt or ''}%"
	return frappe.get_list(
		"Item",
		filters=item_filters,
		or_filters=[["name", "like", like], ["item_name", "like", like]],
		fields=["name", "item_name"],
		order_by="name",
		limit_start=start,
		limit_page_length=page_len,
		as_list=True,
	)


def validate_lot_item(item, lot):
	options = get_lot_item_options(lot)
	if item and options is not None and item not in options:
		frappe.throw(_("Select the Lot Item or one of the Lot's fabric Items."))


def validate_enabled_item(item):
	"""A Process Cost accepts any enabled Item, template or variant."""
	if item and frappe.db.get_value("Item", item, "disabled") != 0:
		frappe.throw(_("Select an enabled Item."))


def is_lot_optional(process_name):
	"""The Process lets its Process Costs leave Lot empty."""
	return bool(process_name and frappe.db.get_value("YRP Process", process_name, LOT_OPTIONAL_FIELD))


def get_lot_filter(doc):
	"""Same-Lot scope; a lot-less cost only meets other lot-less costs."""
	return ["lot", "=", doc.lot] if doc.get("lot") else ["lot", "is", "not set"]


def get_approved_filters():
	"""Submitted, and Approved when the Process Cost workflow is active."""
	filters = [["docstatus", "=", 1]]
	workflow_state_field = base_process_cost.get_active_workflow_state_field("YRP Process Cost")
	if workflow_state_field:
		filters.append([workflow_state_field, "=", "Approved"])
	return filters


def get_latest_valid_process_cost(filters, on_date):
	"""Latest From Date cost whose To Date is empty or on/after `on_date`."""
	on_date = getdate(on_date)
	for row in frappe.get_all(
		"YRP Process Cost",
		filters=filters,
		fields=["name", "to_date"],
		order_by="from_date desc, creation desc",
	):
		if not row.to_date or getdate(row.to_date) >= on_date:
			return row.name
	return None


def get_lotless_process_cost(work_order, status_filters):
	"""Lot-less cost of the same supplier, process and Item, for a Lot Work Order whose Process allows it."""
	if not (work_order.get("lot") and work_order.item and work_order.wo_date):
		return None
	if not is_lot_optional(work_order.process_name):
		return None
	filters = [
		["process_name", "=", work_order.process_name],
		["item", "=", work_order.item],
		["is_expired", "=", 0],
		["is_rework", "=", 1 if work_order.get("is_rework") else 0],
		["from_date", "<=", work_order.wo_date],
		["lot", "is", "not set"],
		*status_filters,
	]
	if work_order.supplier:
		filters.append(["supplier", "=", work_order.supplier])
	return get_latest_valid_process_cost(filters, work_order.wo_date)


def before_validate(doc, method=None):
	if not doc.get("lot"):
		validate_lotless(doc)
		return
	if not doc.get("process_name"):
		return
	if not doc.item:
		doc.item = attribute_db.get_value("SD YRP Lot", doc.lot, "item")
	validate_enabled_item(doc.item)
	if doc.is_new() or doc.has_value_changed("item") or doc.has_value_changed("lot"):
		validate_lot_item(doc.item, doc.lot)
	if doc.item:
		doc.uom = frappe.db.get_value("Item", doc.item, "stock_uom")
	validate_attribute(doc)


def validate_lotless(doc):
	if not is_lot_optional(doc.get("process_name")):
		frappe.throw(_("Please select the lot."))
	validate_enabled_item(doc.item)
	if doc.item:
		doc.uom = frappe.db.get_value("Item", doc.item, "stock_uom")


def validate_attribute(doc):
	"""Attributes come from the Item's IPD; billing has no price for its dependent attribute (Stage)."""
	if not doc.get("depends_on_attribute") or not doc.get("attribute"):
		return
	ipd_name = _resolve_ipd_name(doc.item, doc.lot, doc.process_name)
	if not ipd_name and is_folding_lot(doc.lot):
		return
	if not ipd_name:
		frappe.throw(
			_(
				"Item {0} has no Item Production Detail in Lot {1}. Remove the Attribute for a flat cost."
			).format(doc.item, doc.lot)
		)
	dependent_attribute = frappe.db.get_value("YRP Item Production Detail", ipd_name, "dependent_attribute")
	if doc.attribute == dependent_attribute:
		frappe.throw(
			_(
				"Process Cost cannot depend on {0}, the item's dependent attribute. "
				"Choose another attribute or none."
			).format(dependent_attribute)
		)
