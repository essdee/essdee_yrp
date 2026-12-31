# Copyright (c) 2025, Essdee and contributors
# For license information, please see license.txt
import json

import frappe
from frappe.utils import cint, date_diff, flt, get_datetime, getdate, now_datetime
from yrp import attribute_links as attribute_db
from yrp.attribute_links import value as _attribute_value
from yrp.attribute_read_context import attribute_read_scope
from yrp.utils import get_variant_attr_details, update_if_string_instance
from yrp.yrp.doctype.yrp_item.yrp_item import (
	build_variant_attributes,
	get_attribute_details,
	get_or_create_variant,
	get_variant,
)

from essdee_yrp.lot_pricing import (
	get_lot_override_map,
	get_lot_pricing,
	get_lot_print_state,
	get_production_order_price_map,
	sync_unprinted_box_sticker_prices,
	validate_lot_price_overrides,
)
from essdee_yrp.sales import ppo_lot_link

TRACKED_DATE_FIELDS = {
	"delivery_date": "Delivery Date",
	"dont_deliver_after": "Don't Deliver After",
}

TRACKED_DATE_LABELS = {label: fieldname for fieldname, label in TRACKED_DATE_FIELDS.items()}

PPO_DRAFT_STATUS = "Draft"
PPO_REQUEST_STATUS = "PPO Request"
CLOSED_PO_STATUS = "Closed"
AUTO_AUDIT_CLOSE_FLAG = "allow_auto_audit_close"
REOPEN_PRODUCTION_ORDER_FLAG = "allow_production_order_reopen"
AUDIT_COMPLETE_FINISHING_PLAN_STATUSES = {
	"Audit Completed",
	"Auto Closed",
	"OCR Completed",
}
FG_ITEM_PPO_APPROVER_ROLE_FIELDS = ("merchandising_manager_role",)
NON_FG_ITEM_PPO_APPROVER_ROLE_FIELDS = ("production_planner_role", "merchandising_manager_role")
SYSTEM_GENERATED_ALTERNATIVE_PPO_FLAG = "allow_system_generated_alternative_ppo"


def format_request_timestamp(value=None):
	"""Return a Frappe Datetime value without unsupported microseconds."""
	return get_datetime(value or now_datetime()).replace(microsecond=0).strftime("%Y-%m-%d %H:%M:%S")


def before_cancel(doc, method=None):
	linked_lots = get_linked_lots(doc.name)
	if linked_lots:
		frappe.throw(frappe._("Production Order is linked to Lot(s): {0}").format(", ".join(linked_lots)))


def before_validate(doc, method=None):
	if doc.is_new():
		doc.status = PPO_DRAFT_STATUS
	_apply_essdee_order_entry_details(doc)


ESSDEE_ORDER_ENTRY_FIELDS = {
	"ratio": ("ratio",),
	"mrp": ("mrp",),
	"wholesale_price": ("wholesale", "wholesale_price"),
	"retail_price": ("retail", "retail_price"),
	"production_order_mrp": ("production_order_mrp",),
}


def _entry_key(item, attributes):
	return (
		item or "",
		json.dumps(attributes or {}, sort_keys=True, separators=(",", ":")),
	)


def _apply_essdee_order_entry_details(doc):
	"""Restore Essdee ratio/prices after base YRP expands the entry JSON.

	Base YRP owns variant creation and quantity storage. The Essdee editor adds
	legacy business values to each generic entry; this downstream hook maps only
	those values onto Essdee-owned Custom Fields on the resulting child rows.
	"""
	payload = frappe.parse_json(doc.get("item_details")) if doc.get("item_details") else None
	if not isinstance(payload, list):
		return

	entry_values = {}
	for group in payload:
		if not isinstance(group, dict):
			continue
		item = group.get("item")
		for entry in group.get("entries") or []:
			if not isinstance(entry, dict):
				continue
			entry_values[_entry_key(item, entry.get("attributes"))] = entry

	previous = doc.get_doc_before_save()
	previous_by_key = {}
	previous_by_variant = {}
	if previous:
		for row in previous.get("production_order_details") or []:
			attributes = frappe.parse_json(row.get("attributes_json")) or {}
			previous_by_key[_entry_key(row.get("item"), attributes)] = row
			if row.get("item_variant"):
				previous_by_variant[row.item_variant] = row

	for row in doc.get("production_order_details") or []:
		attributes = frappe.parse_json(row.get("attributes_json")) or {}
		key = _entry_key(row.get("item"), attributes)
		entry = entry_values.get(key) or {}
		old_row = previous_by_key.get(key) or previous_by_variant.get(row.get("item_variant"))

		for target_field, source_fields in ESSDEE_ORDER_ENTRY_FIELDS.items():
			value_found = False
			for source_field in source_fields:
				if source_field in entry:
					row.set(target_field, flt(entry.get(source_field)))
					value_found = True
					break
			if not value_found and old_row:
				row.set(target_field, old_row.get(target_field))


def validate(doc, method=None):
	_validate_ppo_approval_state(doc)
	_validate_tracked_date_update(doc)
	_validate_closed_status_transition(doc)
	_validate_quantity_workflow_lock(doc)
	validate_lot_price_overrides(doc)


def before_update_after_submit(doc, method=None):
	# Frappe routes submitted-document edits through this lifecycle event; keep
	# the workflow locks authoritative even when a caller bypasses the Desk UI.
	_validate_tracked_date_update(doc)
	_validate_closed_status_transition(doc)
	_validate_quantity_workflow_lock(doc)
	validate_lot_price_overrides(doc)


def before_submit(doc, method=None):
	_validate_ppo_submission(doc)
	validate_ppo_request_readiness(doc, doc.posting_date)


def on_submit(doc, method=None):
	doc.db_set("status", "Open", update_modified=False)
	if doc.flags.get("ppo_submitted_directly"):
		log_date = frappe.utils.formatdate(frappe.utils.nowdate(), "dd-mm-yyyy")
		append_comment_log_block(doc, f"[{log_date}] PPO Submitted Directly - {frappe.session.user}")


def onload(doc, method=None):
	can_manage = user_can_manage_production_order()
	doc.set_onload("can_manage_production_order", can_manage)
	if doc.docstatus == 0:
		can_submit_directly = user_can_submit_ppo_directly(doc.item)
		doc.set_onload("can_submit_ppo_directly", can_submit_directly)
		doc.set_onload("can_request_ppo_approval", can_manage and not can_submit_directly)
		doc.set_onload("can_approve_ppo", user_has_any_role(get_ppo_approver_roles(doc.item)))
		doc.set_onload(
			"ppo_approval_request",
			{
				"requested_by": doc.get("ppo_requested_by"),
				"requested_on": doc.get("ppo_requested_on"),
			},
		)

	order_qty = get_order_qty(doc.production_order_details)
	doc.set_onload("items", order_qty)
	doc.set_onload(
		"ordered_details",
		{
			"items": order_qty,
			"ordered": get_ordered_details(doc.production_ordered_details),
		},
	)
	if doc.docstatus != 1:
		return

	doc.set_onload("linked_lots", get_linked_lots(doc.name))
	if doc.status in TRANSFERABLE_PO_STATUSES and not doc.get(TRANSFER_MARKER_FIELD):
		doc.set_onload("alternative_items", get_alternative_items(doc.item))
	if doc.status == QUANTITY_REQUEST_STATUS:
		request = {}
		if doc.get(QUANTITY_REQUEST_FIELD):
			request = frappe.parse_json(doc.get(QUANTITY_REQUEST_FIELD)) or {}
			request["request_type"] = "quantity_ratio"
		elif doc.get(STATUS_REQUEST_FIELD):
			request = frappe.parse_json(doc.get(STATUS_REQUEST_FIELD)) or {}
			request["request_type"] = "status"
		if request:
			if request.get("requested_on"):
				request["requested_on"] = format_request_timestamp(request["requested_on"])
			doc.set_onload("pending_production_order_request", request)
			approver_role = get_quantity_approver_role()
			doc.set_onload(
				"can_approve_production_order_request",
				bool(approver_role and approver_role in frappe.get_roles()),
			)
	if doc.get(INCOMING_TRANSFER_REQUEST_FIELD):
		request = frappe.parse_json(doc.get(INCOMING_TRANSFER_REQUEST_FIELD)) or {}
		if request.get("requested_on"):
			request["requested_on"] = format_request_timestamp(request["requested_on"])
		doc.set_onload("incoming_quantity_transfer_request", request)
		approver_role = get_quantity_approver_role()
		doc.set_onload(
			"can_approve_quantity_transfer_request",
			bool(approver_role and approver_role in frappe.get_roles()),
		)

	price_requests = frappe.get_all(
		"SD YRP PPO Price Request",
		filters={"production_order": doc.name},
		fields=[
			"name",
			"status",
			"requested_by",
			"requested_at",
			"approved_by",
			"approved_at",
		],
		order_by="creation desc",
		limit=20,
	)
	doc.set_onload("price_requests", price_requests)
	pending_name = frappe.db.get_value(
		"SD YRP PPO Price Request", {"production_order": doc.name, "status": "Pending"}
	)
	if pending_name:
		if doc.price_approval_status != "Pending Approval":
			doc.db_set("price_approval_status", "Pending Approval", update_modified=False)
			doc.price_approval_status = "Pending Approval"
		pending_doc = frappe.get_doc("SD YRP PPO Price Request", pending_name)
		doc.set_onload(
			"pending_price_request",
			{
				"name": pending_doc.name,
				"requested_by": pending_doc.requested_by,
				"requested_at": str(pending_doc.requested_at),
				"details": [row.as_dict() for row in pending_doc.price_details],
			},
		)


def _validate_ppo_approval_state(doc):
	if doc.docstatus != 0:
		return
	doc.status = doc.status or PPO_DRAFT_STATUS
	if doc.status not in (PPO_DRAFT_STATUS, PPO_REQUEST_STATUS):
		frappe.throw("A draft Production Order must be in Draft or PPO Request status")
	previous = doc.get_doc_before_save()
	if not previous:
		return
	previous_status = previous.status or PPO_DRAFT_STATUS
	if doc.status != previous_status and not doc.flags.get("allow_ppo_request"):
		frappe.throw("Use the Request PPO Approval button to request approval")


def _validate_ppo_submission(doc):
	if doc.flags.get(SYSTEM_GENERATED_ALTERNATIVE_PPO_FLAG):
		if doc.status != PPO_REQUEST_STATUS:
			frappe.throw("System-generated alternative Production Order must be ready for approval")
		return
	if doc.status == PPO_REQUEST_STATUS:
		require_ppo_approver(doc.item, "approve")
		return
	if not user_can_submit_ppo_directly(doc.item):
		frappe.throw(
			"Send the Production Order for PPO approval before submitting it. Only the Production Planner "
			"role can submit a PPO directly, and only when its item is not in the FG Item Master"
		)
	doc.flags.ppo_submitted_directly = True


def _validate_tracked_date_update(doc):
	if doc.docstatus != 1 or doc.flags.get("allow_tracked_date_change"):
		return
	previous = doc.get_doc_before_save()
	if not previous:
		return
	changed_fields = [
		label
		for fieldname, label in TRACKED_DATE_FIELDS.items()
		if get_date_value(doc.get(fieldname)) != get_date_value(previous.get(fieldname))
	]
	if changed_fields:
		frappe.throw(
			frappe._("Use the Change Dates button to update {0} after submission.").format(
				", ".join(changed_fields)
			)
		)


def _validate_closed_status_transition(doc):
	if doc.docstatus != 1:
		return
	previous = doc.get_doc_before_save()
	if not previous:
		return
	if (
		previous.status == CLOSED_PO_STATUS
		and doc.status != CLOSED_PO_STATUS
		and not doc.flags.get(REOPEN_PRODUCTION_ORDER_FLAG)
	):
		frappe.throw("A closed Production Order cannot be reopened")
	if (
		doc.status == CLOSED_PO_STATUS
		and previous.status != CLOSED_PO_STATUS
		and not doc.flags.get(AUTO_AUDIT_CLOSE_FLAG)
	):
		frappe.throw("Production Order can be closed only after every linked Lot completes audit")


def _validate_quantity_workflow_lock(doc):
	if doc.docstatus != 1:
		return
	previous = doc.get_doc_before_save()
	if not previous:
		return
	quantity_ratio_changed = get_quantity_ratio_snapshot(doc) != get_quantity_ratio_snapshot(previous)
	closing_or_reopening = doc.flags.get(AUTO_AUDIT_CLOSE_FLAG) or doc.flags.get(REOPEN_PRODUCTION_ORDER_FLAG)
	if previous.get(TRANSFER_MARKER_FIELD):
		if doc.status != previous.status and not closing_or_reopening:
			frappe.throw("Status cannot be changed after quantity has been transferred")
		if quantity_ratio_changed:
			frappe.throw("Quantity or Ratio cannot be changed after quantity has been transferred")
	if (
		previous.status == QUANTITY_REQUEST_STATUS
		or previous.get(QUANTITY_REQUEST_FIELD)
		or previous.get(STATUS_REQUEST_FIELD)
	):
		request_changed = doc.get(QUANTITY_REQUEST_FIELD) != previous.get(QUANTITY_REQUEST_FIELD) or doc.get(
			STATUS_REQUEST_FIELD
		) != previous.get(STATUS_REQUEST_FIELD)
		status_changed = doc.status != previous.status
		approval_allowed = any(
			doc.flags.get(flag)
			for flag in (
				"allow_quantity_ratio_approval",
				"allow_status_change_approval",
				"allow_quantity_transfer_approval",
			)
		) or closing_or_reopening
		if not approval_allowed and (quantity_ratio_changed or request_changed or status_changed):
			frappe.throw("Use the appropriate Approve button to complete the pending request")
	if (
		previous.status in TRANSFERABLE_PO_STATUSES
		and quantity_ratio_changed
		and not doc.flags.get("allow_quantity_transfer")
	):
		frappe.throw(
			"Quantity or Ratio cannot be changed when Production Order is Item Changed or Not Processed"
		)
	if previous.get(INCOMING_TRANSFER_REQUEST_FIELD):
		transfer_request_changed = doc.get(INCOMING_TRANSFER_REQUEST_FIELD) != previous.get(
			INCOMING_TRANSFER_REQUEST_FIELD
		)
		if not doc.flags.get("allow_quantity_transfer_approval") and (
			quantity_ratio_changed or transfer_request_changed
		):
			frappe.throw("Use Approve Transfer Quantity to complete the pending transfer request")


def get_sales_item_price_map(item):
	item_doc = frappe.get_cached_doc("Item", item)
	sizes = get_attribute_details(item).get("primary_attribute_values", [])
	pack_out_stage = attribute_db.get_single_value("SD YRP IPD Settings", "default_pack_out_stage")

	price_map = {}

	for size in sizes:
		variant = (
			get_variant(
				item, build_variant_attributes({item_doc.primary_attribute: size}, pack_out_stage, item_doc)
			)
			if item_doc.primary_attribute and item_doc.dependent_attribute
			else None
		)
		candidates = list(
			set(
				filter(
					None,
					[
						variant,
						f"{item}-{size}",
						f"{item.replace(' ', '-')}-{size}",
						f"{item.replace('-', ' ')}-{size}",
					],
				)
			)
		)

		rows = frappe.get_all(
			"SD YRP Sales Item Price",
			filters={"item_variant": ["in", candidates]},
			fields=["item_variant", "rate", "retail_rate", "mrp_rate"],
		)
		price_row = next((r for r in rows if r.item_variant in candidates), None)

		price_map[size] = {
			"wholesale": flt(price_row.rate) if price_row else 0,
			"retail": flt(price_row.retail_rate) if price_row else 0,
			"sales_mrp": flt(price_row.mrp_rate) if price_row and price_row.mrp_rate is not None else None,
		}

	return price_map


def get_box_sticker_mrp_map(production_order, item=None):
	box_sticker_mrp = {}
	if not production_order:
		return box_sticker_mrp

	lots = attribute_db.get_all("SD YRP Lot", filters={"production_order": production_order}, pluck="name")
	if not lots:
		return box_sticker_mrp

	box_sticker_prints = frappe.get_all(
		"SD YRP Box Sticker Print",
		filters={"lot": ["in", lots], "docstatus": 1},
		fields=["name"],
		order_by="modified desc, creation desc",
	)
	for bsp in box_sticker_prints:
		rows = attribute_db.get_all(
			"SD YRP Box Sticker Print Detail", filters={"parent": bsp.name}, fields=["size", "mrp"]
		)

		for row in rows:
			size = _attribute_value(row.size)
			if size not in box_sticker_mrp:
				if row.mrp is not None:
					box_sticker_mrp[size] = flt(row.mrp)

	return box_sticker_mrp


@frappe.whitelist()
def get_order_editor_context(item, production_order=None):
	with attribute_read_scope():
		return _build_order_editor_context(item, production_order)


def _build_order_editor_context(item, production_order=None):
	item_doc = frappe.get_cached_doc("Item", item)
	item_doc.check_permission("read")
	attribute_details = get_attribute_details(item)
	primary_values = attribute_details.get("primary_attribute_values", [])
	sales_item_price = get_sales_item_price_map(item)

	context = {
		"item": item,
		"primary_attribute": attribute_details.get("primary_attribute"),
		"primary_values": primary_values,
		"items": {},
	}

	for size in primary_values:
		price_row = sales_item_price.get(size, {})
		context["items"][size] = {
			"qty": 0,
			"ratio": 0,
			"mrp": 0,
			"wholesale": price_row.get("wholesale", 0),
			"retail": price_row.get("retail", 0),
		}

	if not production_order or not frappe.db.exists("YRP Production Order", production_order):
		return context

	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("read")

	order_qty = get_order_qty(doc.production_order_details)

	for size in primary_values:
		if size not in order_qty:
			continue
		context["items"][size]["qty"] = order_qty[size].get("qty", 0)
		context["items"][size]["ratio"] = order_qty[size].get("ratio", 0)
		context["items"][size]["mrp"] = order_qty[size].get("mrp", context["items"][size]["mrp"])

	context["ordered"] = get_ordered_details(doc.production_ordered_details)

	return context


@frappe.whitelist()
def get_price_update_context(production_order):
	require_ppo_action_role()
	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("read")

	primary_values = get_attribute_details(doc.item).get("primary_attribute_values", [])

	order_qty = get_order_qty(doc.production_order_details)
	production_order_prices = get_production_order_price_map(doc)

	sales_item_price = get_sales_item_price_map(doc.item)
	box_sticker_mrp = get_box_sticker_mrp_map(production_order, doc.item)
	items = {}
	for size in primary_values:
		sales_mrp = sales_item_price.get(size, {}).get("sales_mrp")
		box_mrp = box_sticker_mrp.get(size)

		production_order_mrp = flt(production_order_prices.get(size, 0))
		selected_source = "production_order_mrp"
		items[size] = {
			"qty": flt(order_qty.get(size, {}).get("qty", 0)),
			"ratio": flt(order_qty.get(size, {}).get("ratio", 0)),
			"production_order_mrp": production_order_mrp,
			"sales_mrp": sales_mrp,
			"box_sticker_mrp": box_mrp,
			"has_sales_mrp": sales_mrp is not None,
			"has_box_sticker_mrp": box_mrp is not None,
			"selected_source": selected_source,
		}
	lots = []
	for lot in attribute_db.get_all(
		"SD YRP Lot", filters={"production_order": production_order}, pluck="name", order_by="creation asc"
	):
		pricing = get_lot_pricing(lot, production_order)
		lots.append(pricing)
	return {"primary_values": primary_values, "items": items, "lots": lots}


@frappe.whitelist()
def get_primary_values(item):
	item_doc = frappe.get_cached_doc("Item", item)
	item_doc.check_permission("read")
	if not item_doc.primary_attribute or not item_doc.dependent_attribute:
		frappe.throw(f"Can't Create Production Order for Item {item}")
	attr_details = get_attribute_details(item)
	return attr_details["primary_attribute_values"]


@frappe.whitelist()
def get_order_qty(items):
	with attribute_read_scope():
		return _build_order_qty(items)


def _build_order_qty(items):
	items = [item.as_dict() for item in items]
	order_qty = {}
	for row in items:
		current_variant = frappe.get_cached_doc("Item", row["item_variant"])
		current_item_attribute_details = get_attribute_details(
			current_variant.variant_of or current_variant.name
		)
		primary_attribute = current_item_attribute_details["primary_attribute"]
		for attr in current_variant.attributes:
			if attr.attribute == primary_attribute:
				size = _attribute_value(attr.attribute_value)
				if not size:
					break
				order_qty.setdefault(size, {"qty": 0, "ratio": 0, "mrp": 0, "wholesale": 0, "retail": 0})
				order_qty[size]["qty"] += row["quantity"]
				order_qty[size]["ratio"] += row["ratio"]
				order_qty[size]["mrp"] += row["mrp"]
				order_qty[size]["wholesale"] += row["wholesale_price"]
				order_qty[size]["retail"] += row["retail_price"]
				break
	return order_qty


def get_ordered_details(items):
	with attribute_read_scope():
		return _build_ordered_details(items)


def _build_ordered_details(items):
	items = [item.as_dict() for item in items]
	lot_wise_detail = {}
	for row in items:
		lot_wise_detail.setdefault(row["lot"], {})
		current_variant = frappe.get_cached_doc("Item", row["item_variant"])
		current_item_attribute_details = get_attribute_details(
			current_variant.variant_of or current_variant.name
		)
		primary_attribute = current_item_attribute_details["primary_attribute"]
		for attr in current_variant.attributes:
			if attr.attribute == primary_attribute:
				size = _attribute_value(attr.attribute_value)
				if not size:
					break
				lot_wise_detail[row["lot"]].setdefault(size, {"qty": 0})
				lot_wise_detail[row["lot"]][size]["qty"] += row["quantity"]
				break
	return lot_wise_detail


@frappe.whitelist()
def get_production_order_details(production_order, pieces_per_box=None):
	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("read")
	order_qty = get_order_qty(doc.production_order_details)
	if pieces_per_box is None:
		pieces_per_box = frappe.form_dict.get("pieces_per_box")
	if pieces_per_box is None:
		pieces_per_box = get_fg_pieces_per_box(doc.item)["pieces_per_box"] or None
	if pieces_per_box is not None:
		pieces_per_box = validate_pieces_per_box(pieces_per_box)
		for details in order_qty.values():
			details["piece_qty"] = flt(details.get("qty")) * pieces_per_box
	return order_qty


def validate_pieces_per_box(pieces_per_box):
	piece_value = flt(pieces_per_box)
	pieces_per_box = cint(piece_value)
	if piece_value <= 0 or piece_value != pieces_per_box:
		frappe.throw("Pieces per Box must be a whole number greater than zero")
	return pieces_per_box


@frappe.whitelist()
def get_production_order_print_settings(production_order):
	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("read")
	return get_fg_pieces_per_box(doc.item)


def get_fg_pieces_per_box(item):
	fg_item = frappe.db.exists("SD YRP FG Item Master", item)
	if not fg_item:
		fg_item = frappe.db.get_value("SD YRP FG Item Master", {"item": item}, "name")
	if not fg_item:
		return {"fg_item_exists": False, "pieces_per_box": None}

	return {
		"fg_item_exists": True,
		"pieces_per_box": cint(
			frappe.db.get_value("SD YRP FG Item Master", fg_item, "pcs_per_box")
		),
	}


def has_submitted_box_sticker_for_item(item):
	item_names = item
	if not item_names:
		return False
	return bool(frappe.db.exists("SD YRP Box Sticker Print", {"fg_item": ["in", item_names], "docstatus": 1}))


@frappe.whitelist()
def update_price(production_order, item_details):
	require_ppo_action_role()
	lock_production_orders(production_order)
	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("write")
	if doc.docstatus != 1:
		frappe.throw("Price can be changed only after Production Order is submitted")
	payload = update_if_string_instance(item_details) or {}
	if "items" in payload or "lot_price_overrides" in payload:
		item_details = payload.get("items") or {}
		lot_price_payload = payload.get("lot_price_overrides")
	else:
		item_details = payload
		lot_price_payload = None
	primary = frappe.get_value("Item", doc.item, "primary_attribute")
	sales_item_price = get_sales_item_price_map(doc.item)
	box_sticker_mrp = get_box_sticker_mrp_map(production_order, doc.item)
	lots = attribute_db.get_all("SD YRP Lot", filters={"production_order": production_order}, pluck="name")
	old_prices = {}
	new_prices = {}
	default_changes = False

	for size in item_details:
		for row in doc.production_order_details:
			attrs = get_variant_attr_details(row.item_variant)
			if attrs.get(primary) == size:
				old_prices[size] = {
					"mrp": flt(row.mrp),
					"wholesale": flt(row.wholesale_price),
					"retail": flt(row.retail_price),
				}
				selected_source = item_details[size].get("selected_source")
				if selected_source == "sales_mrp":
					if sales_item_price.get(size, {}).get("sales_mrp") is None:
						frappe.throw(f"Sales MRP not available for size {size}")
					new_mrp = flt(sales_item_price[size]["sales_mrp"])
				elif selected_source == "box_sticker_mrp":
					if box_sticker_mrp.get(size) is None:
						frappe.throw(f"Box Sticker MRP not available for size {size}")
					new_mrp = flt(box_sticker_mrp[size])
				elif selected_source == "production_order_mrp":
					new_mrp = flt(row.mrp)
				else:
					frappe.throw(f"Invalid MRP source for size {size}")
				if new_mrp <= 0 and selected_source != "production_order_mrp":
					frappe.throw(f"MRP must be greater than zero for size {size}")
				new_prices[size] = {
					"mrp": new_mrp,
					"wholesale": flt(row.wholesale_price),
					"retail": flt(row.retail_price),
				}
				if flt(row.mrp) != new_mrp:
					default_changes = True
					row.mrp = new_mrp
				break

	old_overrides = get_lot_override_map(doc)
	override_changes = []
	if lot_price_payload is not None:
		valid_lots = set(lots)
		valid_sizes = set(get_order_qty(doc.production_order_details))
		new_overrides = {}
		for lot, size_prices in (lot_price_payload or {}).items():
			if lot not in valid_lots:
				frappe.throw(f"Lot {lot} is not linked to Production Order {production_order}")
			for size, mrp in (size_prices or {}).items():
				if mrp in (None, ""):
					continue
				if size not in valid_sizes:
					frappe.throw(f"Size {size} is not present in Production Order {production_order}")
				mrp = flt(mrp)
				if mrp <= 0:
					frappe.throw(f"MRP must be greater than zero for Lot {lot}, size {size}")
				new_overrides.setdefault(lot, {})[size] = mrp

		for lot in valid_lots:
			old_lot_prices = old_overrides.get(lot, {})
			new_lot_prices = new_overrides.get(lot, {})
			if old_lot_prices == new_lot_prices:
				continue
			if get_lot_print_state(lot, for_update=True)["locked"]:
				frappe.throw(f"Lot {lot} price is locked because Box Stickers have already been printed")
			for size in set(old_lot_prices) | set(new_lot_prices):
				if old_lot_prices.get(size) != new_lot_prices.get(size):
					override_changes.append((lot, size, old_lot_prices.get(size), new_lot_prices.get(size)))

		doc.set("lot_price_overrides", [])
		for lot in lots:
			for size, mrp in new_overrides.get(lot, {}).items():
				doc.append(
					"lot_price_overrides",
					{
						"lot": lot,
						"size": size,
						"mrp": mrp,
						"changed_by": frappe.session.user,
						"changed_on": now_datetime(),
					},
				)

	if not default_changes and not override_changes:
		return {"default_prices_updated": 0, "lot_prices_updated": 0, "box_sticker_rows_updated": 0}

	doc.save(ignore_permissions=True)
	if default_changes:
		_create_ppo_price_request(production_order, old_prices, new_prices, auto_approved=True)

	if override_changes:
		lines = ["Lot price overrides updated:"]
		for lot, size, old_mrp, new_mrp in override_changes:
			old_label = flt(old_mrp) if old_mrp is not None else "Inherited"
			new_label = flt(new_mrp) if new_mrp is not None else "Inherited"
			lines.append(f"- {lot} / {size}: {old_label} -> {new_label}")
		append_comment_log_block(doc, "\n".join(lines))

	updated_bsp_rows = 0
	lots_to_sync = lots if default_changes else sorted({change[0] for change in override_changes})
	for lot in lots_to_sync:
		updated_bsp_rows += sync_unprinted_box_sticker_prices(lot, production_order)

	return {
		"default_prices_updated": int(default_changes),
		"lot_prices_updated": len(override_changes),
		"box_sticker_rows_updated": updated_bsp_rows,
	}


def _apply_prices_to_ppo(doc, item_details, primary):
	for size in item_details:
		for row in doc.production_order_details:
			attrs = get_variant_attr_details(row.item_variant)
			if attrs.get(primary) == size:
				row.mrp = item_details[size]["mrp"]
				row.wholesale_price = item_details[size]["wholesale"]
				row.retail_price = item_details[size]["retail"]
				break
	doc.save(ignore_permissions=True)


def _create_ppo_price_request(production_order, old_prices, new_prices, auto_approved=False):
	price_details = []
	for size in new_prices:
		old = old_prices.get(size, {})
		price_details.append(
			{
				"size": size,
				"old_mrp": flt(old.get("mrp")),
				"new_mrp": flt(new_prices[size]["mrp"]),
				"old_wholesale_price": flt(old.get("wholesale")),
				"new_wholesale_price": flt(new_prices[size]["wholesale"]),
				"old_retail_price": flt(old.get("retail")),
				"new_retail_price": flt(new_prices[size]["retail"]),
			}
		)
	request = frappe.new_doc("SD YRP PPO Price Request")
	request.production_order = production_order
	request.requested_by = frappe.session.user
	request.requested_at = frappe.utils.now_datetime()
	if auto_approved:
		request.status = "Approved"
		request.approved_by = frappe.session.user
		request.approved_at = frappe.utils.now_datetime()
	else:
		request.status = "Pending"
	request.set("price_details", price_details)
	request.insert(ignore_permissions=True)


@frappe.whitelist()
def update_production_order_date(production_order, date_field, new_date, reason):
	require_ppo_action_role()
	fieldname = get_tracked_date_fieldname(date_field)
	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("write")

	if doc.docstatus != 1:
		frappe.throw("Dates can be changed only after Production Order is submitted")

	if not new_date:
		frappe.throw("New Date is required")

	reason = (reason or "").strip()
	if not reason:
		frappe.throw("Reason is required")

	previous_date = get_date_value(doc.get(fieldname))
	new_date = getdate(new_date)
	if previous_date == new_date:
		frappe.throw("New date is same as the current date")

	previous_lead_time = date_diff(doc.delivery_date, doc.posting_date)
	doc.set(fieldname, new_date)
	new_lead_time = date_diff(doc.delivery_date, doc.posting_date)
	doc.lead_time_given = new_lead_time
	_validate_production_dates(doc)

	doc.append(
		"date_change_history",
		{
			"date_field": TRACKED_DATE_FIELDS[fieldname],
			"previous_date": previous_date,
			"new_date": new_date,
			"reason": reason,
			"previous_lead_time": previous_lead_time,
			"new_lead_time": new_lead_time,
			"changed_by": frappe.session.user,
			"changed_on": now_datetime(),
		},
	)
	doc.flags.allow_tracked_date_change = True
	doc.save(ignore_permissions=True)

	return {
		"date_field": TRACKED_DATE_FIELDS[fieldname],
		"previous_date": previous_date,
		"new_date": new_date,
		"previous_lead_time": previous_lead_time,
		"new_lead_time": new_lead_time,
	}


def get_tracked_date_fieldname(date_field):
	date_field = (date_field or "").strip()
	if date_field in TRACKED_DATE_FIELDS:
		return date_field
	if date_field in TRACKED_DATE_LABELS:
		return TRACKED_DATE_LABELS[date_field]
	frappe.throw("Invalid date field")


def get_date_value(value):
	return getdate(value) if value else None


def _validate_production_dates(doc):
	if doc.delivery_date and doc.posting_date and getdate(doc.delivery_date) < getdate(doc.posting_date):
		frappe.throw("Delivery date is less than Posting Date")
	if (
		doc.delivery_date
		and doc.dont_deliver_after
		and getdate(doc.delivery_date) > getdate(doc.dont_deliver_after)
	):
		frappe.throw("Don't deliver after date is less than delivery date")


QUANTITY_CHANGE_REQUESTED_BY_OPTIONS = ["Sales Team", "Planning Team", "Merch Team"]
QUANTITY_REQUEST_STATUS = "Pending Request"
QUANTITY_REQUEST_FIELD = "quantity_ratio_request"
STATUS_REQUEST_FIELD = "status_change_request"
STATUS_APPROVAL_REQUIRED_STATUSES = ["Item Changed", "Not Processed"]
STATUS_CHANGE_LOCKED_STATUSES = ["Item Changed", "Not Processed"]
SYSTEM_MANAGER_ROLE = "System Manager"


def get_quantity_approver_role():
	return (
		frappe.db.get_single_value("SD YRP MRP Settings", "production_order_quantity_approver_role") or ""
	).strip()


def is_fg_item(item):
	return bool(item) and bool(
		frappe.db.exists("SD YRP FG Item Master", item)
		or frappe.db.exists("SD YRP FG Item Master", {"item": item})
	)


def get_ppo_approver_roles(item):
	"""FG Item Master items need the Merch Manager; other items also allow the Production Planner."""
	fieldnames = (
		FG_ITEM_PPO_APPROVER_ROLE_FIELDS if is_fg_item(item) else NON_FG_ITEM_PPO_APPROVER_ROLE_FIELDS
	)
	return {
		role.strip()
		for fieldname in fieldnames
		if (role := frappe.db.get_single_value("SD YRP MRP Settings", fieldname)) and role.strip()
	}


def user_can_submit_ppo_directly(item):
	"""Production Planners skip PPO approval for items outside the FG Item Master."""
	planner_role = (frappe.db.get_single_value("SD YRP MRP Settings", "production_planner_role") or "").strip()
	return bool(planner_role) and user_has_any_role({planner_role}) and not is_fg_item(item)


def require_ppo_approver(item, action):
	approver_roles = get_ppo_approver_roles(item)
	if is_fg_item(item):
		reason = frappe._("Item {0} is in the FG Item Master").format(item)
	else:
		reason = frappe._("Item {0} is not in the FG Item Master").format(item)
	if not approver_roles:
		frappe.throw(
			frappe._("{0}. Configure its PPO approver role in MRP Settings before you {1} this PPO").format(
				reason, action
			)
		)
	if not user_has_any_role(approver_roles):
		frappe.throw(
			frappe._("{0}, so only the {1} role can {2} this PPO").format(
				reason, " or ".join(sorted(approver_roles)), action
			),
			frappe.PermissionError,
		)


def get_ppo_action_roles():
	settings = frappe.get_cached_doc("SD YRP MRP Settings")
	return {
		row.role.strip()
		for row in settings.get("production_order_action_roles") or []
		if row.role and row.role.strip()
	}


def user_can_manage_production_order():
	user_roles = set(frappe.get_roles())
	return SYSTEM_MANAGER_ROLE in user_roles or bool(user_roles & get_ppo_action_roles())


def require_ppo_action_role():
	allowed_roles = get_ppo_action_roles()
	user_roles = set(frappe.get_roles())
	if not allowed_roles and SYSTEM_MANAGER_ROLE not in user_roles:
		frappe.throw("Configure Production Order Action Roles in MRP Settings")
	if SYSTEM_MANAGER_ROLE not in user_roles and not bool(user_roles & allowed_roles):
		frappe.throw(
			"You do not have a configured Production Order Action Role",
			frappe.PermissionError,
		)


def user_has_any_role(allowed_roles):
	return bool(set(frappe.get_roles()) & set(allowed_roles))


def validate_ppo_request_readiness(doc, posting_date=None):
	"""Run submission business checks before Sales sends the PPO to Merch."""
	doc._validate_mandatory()
	validate_ppo_request_links(doc)

	if not doc.production_term:
		frappe.throw("Production Term is required before requesting PPO approval")
	if frappe.get_value("YRP Production Term", doc.production_term, "docstatus") != 1:
		frappe.throw("Selected Production Term must be submitted before requesting PPO approval")

	posting_date = posting_date or doc.posting_date
	if doc.delivery_date and posting_date and getdate(doc.delivery_date) < getdate(posting_date):
		frappe.throw("Delivery date is less than Posting Date")
	if (
		doc.delivery_date
		and doc.dont_deliver_after
		and getdate(doc.delivery_date) > getdate(doc.dont_deliver_after)
	):
		frappe.throw("Don't deliver after date is less than delivery date")


def validate_ppo_request_links(doc):
	"""Validate links outside save(), where Frappe has not initialized _action."""
	if doc.flags.ignore_links:
		return

	invalid_links, cancelled_links = doc.get_invalid_links()
	for child in doc.get_all_children():
		child_invalid, child_cancelled = child.get_invalid_links(is_submittable=doc.meta.is_submittable)
		invalid_links.extend(child_invalid)
		cancelled_links.extend(child_cancelled)

	if invalid_links:
		message = ", ".join(link[2] for link in invalid_links)
		frappe.throw(frappe._("Could not find {0}").format(message), frappe.LinkValidationError)
	if cancelled_links:
		message = ", ".join(link[2] for link in cancelled_links)
		frappe.throw(
			frappe._("Cannot link cancelled document: {0}").format(message),
			frappe.CancelledLinkError,
		)


def get_quantity_ratio_snapshot(doc):
	return {row.item_variant: (flt(row.quantity), flt(row.ratio)) for row in doc.production_order_details}


def lock_production_orders(*names):
	"""Serialize status and quantity operations for the same PPOs."""
	names = sorted({name for name in names if name})
	if not names:
		return
	production_order = frappe.qb.DocType("YRP Production Order")
	(
		frappe.qb.from_(production_order)
		.select(production_order.name)
		.where(production_order.name.isin(names))
		.orderby(production_order.name)
		.for_update()
	).run()


@frappe.whitelist()
def request_ppo_approval(production_order):
	require_ppo_action_role()

	lock_production_orders(production_order)
	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("write")

	if doc.docstatus != 0:
		frappe.throw("Only a draft Production Order can be sent for PPO approval")
	if (doc.status or PPO_DRAFT_STATUS) != PPO_DRAFT_STATUS:
		frappe.throw("Production Order is already sent for PPO approval")

	# These are the same mandatory, link, term, and date checks that run on
	# submission. Sales must resolve them before Merch receives the request.
	request_posting_date = frappe.utils.nowdate()
	validate_ppo_request_readiness(doc, request_posting_date)

	requested_by = frappe.session.user
	requested_on = now_datetime()
	doc.db_set(
		{
			"status": PPO_REQUEST_STATUS,
			"ppo_requested_by": requested_by,
			"ppo_requested_on": requested_on,
			"posting_date": request_posting_date,
			"lead_time_given": date_diff(doc.delivery_date, request_posting_date),
		}
	)
	append_ppo_request_to_comment_log(doc, requested_by)

	return {
		"status": PPO_REQUEST_STATUS,
		"requested_by": requested_by,
		"requested_on": requested_on,
	}


@frappe.whitelist()
def submit_ppo(production_order):
	lock_production_orders(production_order)
	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("submit")
	if doc.docstatus != 0 or (doc.status or PPO_DRAFT_STATUS) != PPO_DRAFT_STATUS:
		frappe.throw("Only a draft Production Order can be submitted directly")
	doc.submit()
	return {"docstatus": doc.docstatus, "status": doc.status}


@frappe.whitelist()
def request_ppo_changes(production_order, reason):
	require_ppo_approver(
		frappe.db.get_value("YRP Production Order", production_order, "item"), "request changes to"
	)

	reason = (reason or "").strip()
	if not reason:
		frappe.throw("Reason is required to request PPO changes")

	lock_production_orders(production_order)
	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("read")
	if doc.docstatus != 0 or doc.status != PPO_REQUEST_STATUS:
		frappe.throw("Production Order does not have a pending PPO approval request")

	original_requester = doc.get("ppo_requested_by")
	doc.db_set(
		{
			"status": PPO_DRAFT_STATUS,
			"ppo_requested_by": None,
			"ppo_requested_on": None,
		}
	)
	append_ppo_changes_requested_to_comment_log(doc, reason, original_requester)

	return {
		"status": PPO_DRAFT_STATUS,
		"requested_changes_by": frappe.session.user,
		"reason": reason,
	}


@frappe.whitelist()
def approve_ppo(production_order):
	require_ppo_approver(frappe.db.get_value("YRP Production Order", production_order, "item"), "approve")

	lock_production_orders(production_order)
	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("read")

	if doc.docstatus != 0 or doc.status != PPO_REQUEST_STATUS:
		frappe.throw("Production Order does not have a pending PPO approval request")

	doc.flags.ignore_permissions = True
	doc.flags.allow_ppo_approval = True
	doc.submit()
	append_ppo_approval_to_comment_log(doc)

	return {
		"docstatus": doc.docstatus,
		"status": doc.status,
		"approved_by": frappe.session.user,
	}


@frappe.whitelist()
def update_quantity_and_ratio(production_order, size_quantities, size_ratios, requested_by, reason):
	require_ppo_action_role()
	lock_production_orders(production_order)
	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("write")

	if doc.docstatus != 1:
		frappe.throw("Quantity and Ratio can be changed only after Production Order is submitted")

	if doc.status != "Open":
		frappe.throw("Quantity and Ratio update can be requested only when Production Order status is Open")

	if doc.get(TRANSFER_MARKER_FIELD):
		frappe.throw(
			f"Quantity is locked because it was already transferred to {doc.get(TRANSFER_MARKER_FIELD)}"
		)

	if doc.get(QUANTITY_REQUEST_FIELD):
		frappe.throw("A Quantity and Ratio update request is already pending")
	if doc.get(STATUS_REQUEST_FIELD):
		frappe.throw("A status change request is already pending")
	if doc.get(INCOMING_TRANSFER_REQUEST_FIELD):
		frappe.throw("Approve the incoming quantity transfer before requesting a Quantity and Ratio update")

	if doc.production_ordered_details:
		frappe.throw("Cannot update quantity or ratio. Quantities are already ordered against Lots")

	if not doc.production_order_details:
		frappe.throw("Production Order has no size details to update")

	approver_role = get_quantity_approver_role()
	if not approver_role:
		frappe.throw(
			"Set Production Order Quantity Approver Role in MRP Settings before requesting an update"
		)

	if requested_by not in QUANTITY_CHANGE_REQUESTED_BY_OPTIONS:
		frappe.throw("Who Told to Change must be one of: " + ", ".join(QUANTITY_CHANGE_REQUESTED_BY_OPTIONS))

	reason = (reason or "").strip()
	if not reason:
		frappe.throw("Reason is required")

	size_quantities = frappe.parse_json(size_quantities) or {}
	size_ratios = frappe.parse_json(size_ratios) or {}

	rows_by_size = get_rows_by_size(doc)
	new_quantities = validate_size_quantities(size_quantities, rows_by_size)
	new_ratios = validate_size_ratios(size_ratios, rows_by_size)
	change_details = get_quantity_ratio_changes(rows_by_size, new_quantities, new_ratios)

	if not change_details["qty_changes"] and not change_details["ratio_changes"]:
		frappe.throw("No quantity or ratio was changed")
	if change_details["qty_changes"] and change_details["qty_new_total"] <= 0:
		frappe.throw("At least one size must have a quantity greater than zero")

	request = {
		"original_quantities": change_details["original_quantities"],
		"original_ratios": change_details["original_ratios"],
		"requested_quantities": change_details["requested_quantities"],
		"requested_ratios": change_details["requested_ratios"],
		"requested_by": requested_by,
		"reason": reason,
		"requested_user": frappe.session.user,
		"requested_on": format_request_timestamp(),
		"previous_status": doc.status,
	}
	doc.db_set(
		{
			QUANTITY_REQUEST_FIELD: frappe.as_json(request),
			"status": QUANTITY_REQUEST_STATUS,
		}
	)
	append_quantity_ratio_request_to_comment_log(doc, change_details, request)

	return {
		"status": QUANTITY_REQUEST_STATUS,
		"qty_old_total": change_details["qty_old_total"],
		"qty_new_total": change_details["qty_new_total"],
	}


@frappe.whitelist()
def approve_quantity_and_ratio(production_order):
	approver_role = get_quantity_approver_role()
	if not approver_role:
		frappe.throw("Production Order Quantity Approver Role is not configured in MRP Settings")
	if approver_role not in frappe.get_roles():
		frappe.throw(
			f"Only users with the {approver_role} role can approve this request",
			frappe.PermissionError,
		)

	lock_production_orders(production_order)
	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("read")

	if doc.docstatus != 1 or doc.status != QUANTITY_REQUEST_STATUS:
		frappe.throw("Production Order does not have a pending Quantity and Ratio update request")
	if doc.get(STATUS_REQUEST_FIELD):
		frappe.throw("Production Order has a pending status change request, not a Quantity and Ratio request")
	if doc.get(INCOMING_TRANSFER_REQUEST_FIELD):
		frappe.throw("Approve the incoming quantity transfer before approving a Quantity and Ratio request")
	if doc.get(TRANSFER_MARKER_FIELD):
		frappe.throw(
			f"Quantity is locked because it was already transferred to {doc.get(TRANSFER_MARKER_FIELD)}"
		)
	if doc.production_ordered_details:
		frappe.throw("Cannot approve the request. Quantities are already ordered against Lots")

	request = frappe.parse_json(doc.get(QUANTITY_REQUEST_FIELD)) or {}
	if not request:
		frappe.throw("Pending Quantity and Ratio request details are missing")
	if request.get("previous_status") != "Open":
		frappe.throw("Pending Quantity and Ratio request has an invalid previous status")

	rows_by_size = get_rows_by_size(doc)
	original_quantities = validate_size_quantities(request.get("original_quantities") or {}, rows_by_size)
	original_ratios = validate_size_ratios(request.get("original_ratios") or {}, rows_by_size)
	new_quantities = validate_size_quantities(request.get("requested_quantities") or {}, rows_by_size)
	new_ratios = validate_size_ratios(request.get("requested_ratios") or {}, rows_by_size)

	for size, row in rows_by_size.items():
		if size not in original_quantities or size not in original_ratios:
			frappe.throw(f"Pending request is missing the original values for size {size}")
		if flt(row.quantity) != flt(original_quantities[size]) or flt(row.ratio) != flt(
			original_ratios[size]
		):
			frappe.throw(
				"Production Order quantity or ratio changed while the request was pending. Create a new request"
			)

	change_details = get_quantity_ratio_changes(rows_by_size, new_quantities, new_ratios)
	if not change_details["qty_changes"] and not change_details["ratio_changes"]:
		frappe.throw("Pending request does not contain any quantity or ratio change")
	if change_details["qty_changes"] and change_details["qty_new_total"] <= 0:
		frappe.throw("At least one size must have a quantity greater than zero")

	for size, row in rows_by_size.items():
		row.quantity = change_details["requested_quantities"][size]
		row.ratio = change_details["requested_ratios"][size]

	doc.status = "Open"
	doc.set(QUANTITY_REQUEST_FIELD, None)
	doc.flags.allow_quantity_ratio_approval = True
	doc.save(ignore_permissions=True)

	approved_by = frappe.session.user
	append_quantity_ratio_to_comment_log(doc, change_details, request, approved_by)

	return {
		"status": doc.status,
		"qty_old_total": change_details["qty_old_total"],
		"qty_new_total": change_details["qty_new_total"],
	}


def get_rows_by_size(doc):
	"""Map each size (variant's primary attribute value) to its per-size row."""
	primary_attribute = frappe.get_value("Item", doc.item, "primary_attribute")
	rows_by_size = {}
	for row in doc.production_order_details:
		size = get_variant_attr_details(row.item_variant).get(primary_attribute) or row.item_variant
		if size in rows_by_size:
			frappe.throw(f"Production Order has more than one row for size {size}")
		rows_by_size[size] = row
	return rows_by_size


def validate_size_quantities(size_quantities, rows_by_size):
	"""Check every payload size exists and every quantity is a whole number >= 0."""
	new_quantities = {}
	for size, qty in size_quantities.items():
		if size not in rows_by_size:
			frappe.throw(f"Size {size} is not part of this Production Order")
		qty = flt(qty)
		if qty < 0:
			frappe.throw(f"Quantity for size {size} cannot be negative")
		if qty != cint(qty):
			frappe.throw(f"Quantity for size {size} must be a whole number")
		new_quantities[size] = cint(qty)
	return new_quantities


def validate_size_ratios(size_ratios, rows_by_size):
	"""Check every payload size exists and every ratio is a number >= 0."""
	new_ratios = {}
	for size, ratio in size_ratios.items():
		if size not in rows_by_size:
			frappe.throw(f"Size {size} is not part of this Production Order")
		ratio = flt(ratio)
		if ratio < 0:
			frappe.throw(f"Ratio for size {size} cannot be negative")
		new_ratios[size] = ratio
	return new_ratios


def get_quantity_ratio_changes(rows_by_size, new_quantities, new_ratios):
	details = {
		"original_quantities": {},
		"original_ratios": {},
		"requested_quantities": {},
		"requested_ratios": {},
		"qty_changes": [],
		"ratio_changes": [],
		"qty_old_total": 0,
		"qty_new_total": 0,
	}
	for size, row in rows_by_size.items():
		old_qty = flt(row.quantity)
		new_qty = new_quantities.get(size, old_qty)
		old_ratio = flt(row.ratio)
		new_ratio = new_ratios.get(size, old_ratio)

		details["original_quantities"][size] = old_qty
		details["original_ratios"][size] = old_ratio
		details["requested_quantities"][size] = new_qty
		details["requested_ratios"][size] = new_ratio
		details["qty_old_total"] += old_qty
		details["qty_new_total"] += new_qty

		if new_qty != old_qty:
			details["qty_changes"].append({"size": size, "old_qty": old_qty, "new_qty": new_qty})
		if new_ratio != old_ratio:
			details["ratio_changes"].append({"size": size, "old_ratio": old_ratio, "new_ratio": new_ratio})

	return details


def get_quantity_ratio_change_lines(change_details):
	lines = []
	for change in change_details["qty_changes"]:
		lines.append(
			f"Quantity {_attribute_value(change['size'])}: {format_comment_qty(change['old_qty'])} -> {format_comment_qty(change['new_qty'])}"
		)
	if change_details["qty_changes"]:
		lines.append(
			f"Quantity Total: {format_comment_qty(change_details['qty_old_total'])} -> "
			f"{format_comment_qty(change_details['qty_new_total'])}"
		)
	for change in change_details["ratio_changes"]:
		lines.append(
			f"Ratio {_attribute_value(change['size'])}: {format_comment_qty(change['old_ratio'])} -> {format_comment_qty(change['new_ratio'])}"
		)
	return lines


def append_quantity_ratio_request_to_comment_log(doc, change_details, request):
	log_date = frappe.utils.formatdate(frappe.utils.nowdate(), "dd-mm-yyyy")
	lines = [f"[{log_date}] Quantity/Ratio Update Requested - {request['requested_user']}"]
	lines.extend(get_quantity_ratio_change_lines(change_details))
	lines.extend(
		[
			f"Who Told to Change: {request['requested_by']}",
			f"Reason: {request['reason']}",
		]
	)
	append_comment_log_block(doc, "\n".join(lines))


def append_quantity_ratio_to_comment_log(doc, change_details, request, approved_by):
	log_date = frappe.utils.formatdate(frappe.utils.nowdate(), "dd-mm-yyyy")
	lines = [f"[{log_date}] Quantity/Ratio Update Approved - {approved_by}"]
	lines.extend(get_quantity_ratio_change_lines(change_details))
	lines.extend(
		[
			f"Who Told to Change: {request['requested_by']}",
			f"Requested By: {request['requested_user']}",
			f"Reason: {request['reason']}",
		]
	)
	append_comment_log_block(doc, "\n".join(lines))


def append_comment_log_block(doc, block):
	"""Append a plain-text block to the read-only 'comment_log' field.

	The doc is submitted and 'comment_log' is read_only, so write via db_set."""
	existing = doc.comment_log or ""
	doc.db_set("comment_log", f"{existing}\n{block}" if existing else block)


def append_ppo_request_to_comment_log(doc, requested_by):
	log_date = frappe.utils.formatdate(frappe.utils.nowdate(), "dd-mm-yyyy")
	append_comment_log_block(
		doc,
		f"[{log_date}] PPO Approval Requested - {requested_by}",
	)


def append_ppo_approval_to_comment_log(doc):
	log_date = frappe.utils.formatdate(frappe.utils.nowdate(), "dd-mm-yyyy")
	lines = [
		f"[{log_date}] PPO Approved and Submitted - {frappe.session.user}",
	]
	if doc.get("ppo_requested_by"):
		lines.append(f"Requested By: {doc.get('ppo_requested_by')}")
	append_comment_log_block(doc, "\n".join(lines))


def append_ppo_changes_requested_to_comment_log(doc, reason, original_requester=None):
	log_date = frappe.utils.formatdate(frappe.utils.nowdate(), "dd-mm-yyyy")
	lines = [
		f"[{log_date}] PPO Changes Requested - {frappe.session.user}",
		f"Reason: {reason}",
	]
	if original_requester:
		lines.append(f"Original Request By: {original_requester}")
	append_comment_log_block(doc, "\n".join(lines))


def format_comment_qty(value):
	value = flt(value)
	if value == cint(value):
		return str(cint(value))
	return str(value)


@frappe.whitelist()
def create_lot(production_order, lot_name):
	require_ppo_action_role()
	if frappe.db.exists("SD YRP Lot", lot_name):
		frappe.throw(frappe._("Lot Name {0} already exists").format(lot_name))
	po_doc = frappe.get_doc("YRP Production Order", production_order)
	po_doc.check_permission("read")
	lot = frappe.new_doc("SD YRP Lot")
	lot.lot_name = lot_name
	lot.production_order = production_order
	lot.item = po_doc.item
	lot.status = "Open"
	lot.insert(ignore_permissions=True)
	return lot.name


@frappe.whitelist()
def link_lot(production_order, lot_name):
	"""Link a fresh Lot (no Production Order, Item or IPD) to the Production Order."""
	require_ppo_action_role()
	ppo_lot_link.validate_lot_is_unlinked(frappe.get_doc("SD YRP Lot", lot_name))
	return change_lot_production_order(production_order, lot_name)


def change_lot_production_order(production_order, lot_name):
	require_ppo_action_role()
	lot = frappe.get_doc("SD YRP Lot", lot_name)
	po_doc = frappe.get_doc("YRP Production Order", production_order)
	lot.check_permission("read")
	po_doc.check_permission("read")
	if lot.item and lot.item != po_doc.item:
		frappe.throw("This Lot is linked with a different Item")
	if lot.production_order and lot.production_order != production_order:
		frappe.throw(f"This Lot is already linked with Production Order {lot.production_order}")
	lot.production_order = production_order
	if not lot.item:
		lot.item = po_doc.item
	lot.status = "Open"
	lot.save(ignore_permissions=True)
	return lot.name


# "Closed" exists in the field options but is reserved for Finishing Plan
# automation - it cannot be set manually through change_status.
CHANGEABLE_PO_STATUSES = ["Open", "Item Changed", "Not Processed"]


def get_linked_lots(production_order):
	return attribute_db.get_all(
		"SD YRP Lot",
		filters={"production_order": production_order},
		pluck="name",
		order_by="name asc",
	)


def close_production_order_if_all_lots_audited(production_order):
	"""Close a submitted Production Order after every linked Lot finishes audit."""
	if not production_order:
		return False

	lock_production_orders(production_order)
	doc = frappe.get_doc("YRP Production Order", production_order)
	if doc.docstatus != 1 or doc.status == CLOSED_PO_STATUS:
		return False

	linked_lots = get_linked_lots(production_order)
	if not linked_lots:
		return False

	finishing_plans = frappe.get_all(
		"SD YRP Finishing Plan",
		filters={"lot": ("in", linked_lots)},
		fields=["lot", "fp_status"],
	)
	statuses_by_lot = {lot: [] for lot in linked_lots}
	for finishing_plan in finishing_plans:
		statuses_by_lot.setdefault(finishing_plan.lot, []).append(finishing_plan.fp_status)

	if any(
		not statuses or any(status not in AUDIT_COMPLETE_FINISHING_PLAN_STATUSES for status in statuses)
		for statuses in statuses_by_lot.values()
	):
		return False

	old_status = doc.status or ""
	log_date = frappe.utils.formatdate(frappe.utils.nowdate(), "dd-mm-yyyy")
	append_comment_log_block(
		doc,
		"\n".join(
			[
				f"[{log_date}] Production Order Auto Closed after Finishing Audit",
				f"Status: {old_status or 'None'} -> {CLOSED_PO_STATUS}",
			]
		),
	)
	doc.status = CLOSED_PO_STATUS
	doc.flags[AUTO_AUDIT_CLOSE_FLAG] = True
	doc.save(ignore_permissions=True)
	return True


@frappe.whitelist()
def reopen_production_order(production_order):
	if "System Manager" not in frappe.get_roles():
		frappe.throw("Only System Manager can reopen a Production Order")

	lock_production_orders(production_order)
	doc = frappe.get_doc("YRP Production Order", production_order)
	if doc.docstatus != 1 or doc.status != CLOSED_PO_STATUS:
		frappe.throw("Only a submitted, closed Production Order can be reopened")

	log_date = frappe.utils.formatdate(frappe.utils.nowdate(), "dd-mm-yyyy")
	append_comment_log_block(
		doc,
		"\n".join(
			[
				f"[{log_date}] Production Order Reopened - {frappe.session.user}",
				f"Status: {CLOSED_PO_STATUS} -> Open",
			]
		),
	)
	doc.status = "Open"
	doc.flags[REOPEN_PRODUCTION_ORDER_FLAG] = True
	doc.save(ignore_permissions=True)
	return {"old_status": CLOSED_PO_STATUS, "new_status": "Open"}


def validate_status_change_has_no_linked_lot(production_order, action="changed"):
	linked_lots = get_linked_lots(production_order)
	if linked_lots:
		frappe.throw(
			f"Status cannot be {action} because Production Order is linked to Lot(s): "
			+ ", ".join(linked_lots)
		)


@frappe.whitelist()
def change_status(production_order, new_status, reason):
	require_ppo_action_role()
	lock_production_orders(production_order)
	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("write")

	if doc.docstatus != 1:
		frappe.throw("Status can be changed only after Production Order is submitted")
	validate_status_change_has_no_linked_lot(production_order)

	if doc.status in STATUS_CHANGE_LOCKED_STATUSES:
		frappe.throw(f"Status cannot be changed after {doc.status} is approved")

	if doc.get(TRANSFER_MARKER_FIELD):
		frappe.throw(
			f"Status is locked because quantity was already transferred to {doc.get(TRANSFER_MARKER_FIELD)}"
		)

	if (
		doc.status == QUANTITY_REQUEST_STATUS
		or doc.get(QUANTITY_REQUEST_FIELD)
		or doc.get(STATUS_REQUEST_FIELD)
	):
		frappe.throw("Status cannot be changed while another request is pending")
	if doc.get(INCOMING_TRANSFER_REQUEST_FIELD):
		frappe.throw("Status cannot be changed while an incoming quantity transfer is pending")

	if new_status not in CHANGEABLE_PO_STATUSES:
		frappe.throw("Status must be one of: " + ", ".join(CHANGEABLE_PO_STATUSES))

	reason = (reason or "").strip()
	if not reason:
		frappe.throw("Reason is required")

	old_status = doc.status or ""
	if new_status == old_status:
		frappe.throw("New status is same as the current status")

	if new_status in STATUS_APPROVAL_REQUIRED_STATUSES:
		approver_role = get_quantity_approver_role()
		if not approver_role:
			frappe.throw(
				"Set Production Order Quantity Approver Role in MRP Settings before requesting a status change"
			)

		request = {
			"previous_status": old_status,
			"requested_status": new_status,
			"reason": reason,
			"requested_user": frappe.session.user,
			"requested_on": format_request_timestamp(),
		}
		doc.db_set(
			{
				STATUS_REQUEST_FIELD: frappe.as_json(request),
				"status": QUANTITY_REQUEST_STATUS,
			}
		)
		append_status_change_request_to_comment_log(doc, request)
		return {
			"old_status": old_status,
			"new_status": QUANTITY_REQUEST_STATUS,
			"requested_status": new_status,
			"approval_required": True,
		}

	doc.db_set("status", new_status)
	log_date = frappe.utils.formatdate(frappe.utils.nowdate(), "dd-mm-yyyy")
	append_comment_log_block(
		doc,
		"\n".join(
			[
				f"[{log_date}] Status Changed - {frappe.session.user}",
				f"Status: {old_status or 'None'} -> {new_status}",
				f"Reason: {reason}",
			]
		),
	)

	return {
		"old_status": old_status,
		"new_status": new_status,
		"approval_required": False,
	}


@frappe.whitelist()
def approve_status_change(production_order):
	approver_role = get_quantity_approver_role()
	if not approver_role:
		frappe.throw("Production Order Quantity Approver Role is not configured in MRP Settings")
	if approver_role not in frappe.get_roles():
		frappe.throw(
			f"Only users with the {approver_role} role can approve this request",
			frappe.PermissionError,
		)

	lock_production_orders(production_order)
	doc = frappe.get_doc("YRP Production Order", production_order)
	doc.check_permission("read")

	if doc.docstatus != 1 or doc.status != QUANTITY_REQUEST_STATUS:
		frappe.throw("Production Order does not have a pending status change request")
	validate_status_change_has_no_linked_lot(production_order, action="approved")
	if doc.get(TRANSFER_MARKER_FIELD):
		frappe.throw(
			f"Status is locked because quantity was already transferred to {doc.get(TRANSFER_MARKER_FIELD)}"
		)
	if doc.get(QUANTITY_REQUEST_FIELD):
		frappe.throw("Production Order has a pending Quantity and Ratio request, not a status change request")

	request = frappe.parse_json(doc.get(STATUS_REQUEST_FIELD)) or {}
	if not request:
		frappe.throw("Pending status change request details are missing")

	previous_status = request.get("previous_status")
	requested_status = request.get("requested_status")
	if not previous_status or requested_status not in STATUS_APPROVAL_REQUIRED_STATUSES:
		frappe.throw("Pending status change request is invalid")

	doc.status = requested_status
	doc.set(STATUS_REQUEST_FIELD, None)
	doc.flags.allow_status_change_approval = True
	doc.save(ignore_permissions=True)

	approved_by = frappe.session.user
	append_status_change_approved_to_comment_log(doc, request, approved_by)

	return {
		"old_status": previous_status,
		"new_status": requested_status,
	}


def append_status_change_request_to_comment_log(doc, request):
	log_date = frappe.utils.formatdate(frappe.utils.nowdate(), "dd-mm-yyyy")
	append_comment_log_block(
		doc,
		"\n".join(
			[
				f"[{log_date}] Status Change Requested - {request['requested_user']}",
				f"Status: {request['previous_status']} -> {request['requested_status']}",
				f"Reason: {request['reason']}",
			]
		),
	)


def append_status_change_approved_to_comment_log(doc, request, approved_by):
	log_date = frappe.utils.formatdate(frappe.utils.nowdate(), "dd-mm-yyyy")
	append_comment_log_block(
		doc,
		"\n".join(
			[
				f"[{log_date}] Status Change Approved - {approved_by}",
				f"Status: {request['previous_status']} -> {request['requested_status']}",
				f"Requested By: {request['requested_user']}",
				f"Reason: {request['reason']}",
			]
		),
	)


# A PPO can push its quantity out only from these statuses. "Open" is still live and
# "Closed" is Finishing Plan automation, so neither may be re-routed.
TRANSFERABLE_PO_STATUSES = ["Item Changed", "Not Processed"]
TRANSFER_TARGET_STATUSES = ["Open", "Item Changed", "Not Processed"]

TRANSFER_MARKER_FIELD = "transferred_to_ppo"
INCOMING_TRANSFER_REQUEST_FIELD = "incoming_quantity_transfer_request"


def has_transfer_marker_field():
	"""The one-shot marker is a DocType change, so it is absent until migrate has run."""
	return frappe.get_meta("YRP Production Order").has_field(TRANSFER_MARKER_FIELD)


def has_incoming_transfer_request_field():
	return frappe.get_meta("YRP Production Order").has_field(INCOMING_TRANSFER_REQUEST_FIELD)


from essdee_yrp.item_alternatives import get_alternative_items


def get_transfer_quantities(doc):
	"""Per-size quantity this Production Order would push out.

	Rows are seeded for every size on save, so the zero rows carry no intent and are skipped."""
	transfers = {}
	for size, row in get_rows_by_size(doc).items():
		qty = flt(row.quantity)
		if qty > 0:
			transfers[size] = qty
	return transfers


@frappe.whitelist()
def transfer_quantity_to_ppo(source_production_order, target_production_order, reason):
	require_ppo_action_role()
	if not target_production_order:
		frappe.throw("Target Production Order is required")
	if target_production_order == source_production_order:
		frappe.throw("Target Production Order must be different from this Production Order")

	lock_production_orders(source_production_order, target_production_order)
	doc = frappe.get_doc("YRP Production Order", source_production_order)
	doc.check_permission("write")

	if not has_transfer_marker_field():
		frappe.throw(
			"Cannot transfer quantity. Run bench migrate first - the transfer marker field is missing"
		)
	if not has_incoming_transfer_request_field():
		frappe.throw(
			"Cannot transfer quantity. Run bench migrate first - the incoming transfer request field is missing"
		)

	if doc.docstatus != 1:
		frappe.throw("Quantity can be transferred only after Production Order is submitted")

	if doc.status not in TRANSFERABLE_PO_STATUSES:
		frappe.throw(
			"Quantity can be transferred only when status is one of: " + ", ".join(TRANSFERABLE_PO_STATUSES)
		)

	if doc.get(TRANSFER_MARKER_FIELD):
		frappe.throw(f"Quantity is already requested or transferred to {doc.get(TRANSFER_MARKER_FIELD)}")
	if doc.get(INCOMING_TRANSFER_REQUEST_FIELD):
		frappe.throw("Approve the incoming quantity transfer before transferring this Production Order")

	if doc.production_ordered_details:
		frappe.throw("Cannot transfer quantity. Quantities are already ordered against Lots")

	if not doc.production_order_details:
		frappe.throw("Production Order has no size details to transfer")

	reason = (reason or "").strip()
	if not reason:
		frappe.throw("Reason is required")

	if not frappe.db.exists("YRP Production Order", target_production_order):
		frappe.throw(f"Production Order {target_production_order} does not exist")

	target = frappe.get_doc("YRP Production Order", target_production_order)
	target.check_permission("write")

	if target.docstatus != 1:
		frappe.throw(f"Target Production Order {target.name} is not submitted")

	if target.status not in TRANSFER_TARGET_STATUSES:
		frappe.throw(f"Target Production Order {target.name} is Closed or has a pending update request")

	if target.get(TRANSFER_MARKER_FIELD):
		frappe.throw(f"Target Production Order {target.name} already transferred its quantity and is locked")
	if target.get(INCOMING_TRANSFER_REQUEST_FIELD):
		frappe.throw(f"Target Production Order {target.name} already has a pending quantity transfer request")

	# The dialog's get_query is advisory only, so the alternative set is re-asserted here.
	if target.item not in get_alternative_items(doc.item):
		frappe.throw(f"Item {target.item} is not an alternative item of {doc.item}")

	approver_role = get_quantity_approver_role()
	if not approver_role:
		frappe.throw(
			"Set Production Order Quantity Approver Role in MRP Settings before requesting a quantity transfer"
		)

	transfers = get_transfer_quantities(doc)
	if not transfers:
		frappe.throw("Production Order has no quantity to transfer")

	target_rows_by_size = get_rows_by_size(target)
	validate_transfer_target_sizes(target, transfers, target_rows_by_size)

	changes = []
	for size, qty in transfers.items():
		old_qty = flt(target_rows_by_size[size].quantity) if size in target_rows_by_size else 0
		changes.append(
			{
				"size": size,
				"qty": qty,
				"old_qty": old_qty,
				"new_qty": old_qty + qty,
			}
		)

	request = {
		"transfer_reference": frappe.generate_hash(length=10),
		"source_production_order": doc.name,
		"source_status": doc.status,
		"target_previous_status": target.status,
		"transfers": transfers,
		"target_original_quantities": {
			_attribute_value(change["size"]): change["old_qty"] for change in changes
		},
		"requested_user": frappe.session.user,
		"requested_on": format_request_timestamp(),
		"reason": reason,
	}
	target.db_set(
		{
			INCOMING_TRANSFER_REQUEST_FIELD: frappe.as_json(request),
			"status": QUANTITY_REQUEST_STATUS,
		}
	)
	doc.db_set(TRANSFER_MARKER_FIELD, target.name)

	return {
		"target_production_order": target.name,
		"requested": {_attribute_value(change["size"]): change["qty"] for change in changes},
		"status": "Pending Approval",
	}


@frappe.whitelist()
def approve_quantity_transfer(production_order):
	approver_role = get_quantity_approver_role()
	if not approver_role:
		frappe.throw("Production Order Quantity Approver Role is not configured in MRP Settings")
	if approver_role not in frappe.get_roles():
		frappe.throw(
			f"Only users with the {approver_role} role can approve this request",
			frappe.PermissionError,
		)

	target = frappe.get_doc("YRP Production Order", production_order)
	request = frappe.parse_json(target.get(INCOMING_TRANSFER_REQUEST_FIELD)) or {}
	source_name = request.get("source_production_order")
	if not source_name:
		frappe.throw("Pending quantity transfer request details are missing")

	lock_production_orders(source_name, production_order)
	target = frappe.get_doc("YRP Production Order", production_order)
	target.check_permission("read")
	source = frappe.get_doc("YRP Production Order", source_name)
	request = frappe.parse_json(target.get(INCOMING_TRANSFER_REQUEST_FIELD)) or {}
	if request.get("source_production_order") != source_name:
		frappe.throw("Quantity transfer request changed while approval was pending. Reload and try again")

	target_previous_status = request.get("target_previous_status")
	if target_previous_status not in TRANSFER_TARGET_STATUSES:
		frappe.throw("Pending quantity transfer request has an invalid destination status")
	if target.docstatus != 1 or target.status != QUANTITY_REQUEST_STATUS:
		frappe.throw("Destination Production Order does not have a pending quantity transfer request")
	if target.get(TRANSFER_MARKER_FIELD):
		frappe.throw(
			f"Destination Production Order already transferred its quantity to {target.get(TRANSFER_MARKER_FIELD)}"
		)
	if source.docstatus != 1 or source.status not in TRANSFERABLE_PO_STATUSES:
		frappe.throw("Source Production Order is no longer eligible to transfer quantity")
	if source.get(TRANSFER_MARKER_FIELD) != target.name:
		frappe.throw("Source Production Order transfer marker does not match this request")
	if source.transferred_on:
		frappe.throw("This quantity transfer was already approved")
	if target.item not in get_alternative_items(source.item):
		frappe.throw(f"Item {target.item} is not an alternative item of {source.item}")

	transfers = {size: flt(qty) for size, qty in (request.get("transfers") or {}).items() if flt(qty) > 0}
	if not transfers:
		frappe.throw("Pending quantity transfer request has no quantity")

	target_rows_by_size = get_rows_by_size(target)
	missing_sizes = validate_transfer_target_sizes(target, transfers, target_rows_by_size)
	original_quantities = request.get("target_original_quantities") or {}
	for size in transfers:
		if size not in original_quantities:
			frappe.throw(
				f"Pending quantity transfer request is missing the original quantity for size {size}"
			)
		current_qty = flt(target_rows_by_size[size].quantity) if size in target_rows_by_size else 0
		if current_qty != flt(original_quantities[size]):
			frappe.throw(
				f"Destination quantity for size {size} changed while approval was pending. Create a new transfer request"
			)

	if missing_sizes:
		target_rows_by_size.update(add_target_size_rows(target, missing_sizes))

	changes = []
	for size, qty in transfers.items():
		row = target_rows_by_size[size]
		old_qty = flt(row.quantity)
		row.quantity = old_qty + qty
		changes.append(
			{
				"size": size,
				"qty": qty,
				"old_qty": old_qty,
				"new_qty": flt(row.quantity),
			}
		)

	target.set(INCOMING_TRANSFER_REQUEST_FIELD, None)
	target.status = target_previous_status
	target.flags.allow_quantity_transfer = True
	target.flags.allow_quantity_transfer_approval = True
	target.save(ignore_permissions=True)
	approved_by = frappe.session.user
	approved_on = now_datetime()
	source.db_set("transferred_on", approved_on)
	append_quantity_transfer_history(
		source,
		target,
		changes,
		request,
		approved_by,
		approved_on,
	)

	return {
		"source_production_order": source.name,
		"target_production_order": target.name,
		"status": target.status,
		"transferred": {_attribute_value(change["size"]): change["qty"] for change in changes},
	}


def validate_transfer_target_sizes(target, transfers, target_rows_by_size):
	missing_sizes = [size for size in transfers if size not in target_rows_by_size]
	if missing_sizes:
		target_sizes = get_attribute_details(target.item).get("primary_attribute_values", [])
		unknown_sizes = [size for size in missing_sizes if size not in target_sizes]
		if unknown_sizes:
			frappe.throw(
				f"Item {target.item} of Production Order {target.name} is not made in size {', '.join(unknown_sizes)}"
			)
	return missing_sizes


def add_target_size_rows(target, sizes):
	"""Append rows for sizes the target has no row for, and return them keyed by size.

	update_order seeds a row per size on save, so this only fires when the target was
	saved before its item gained the size. The variant, stage and price seeding mirror
	update_order so the new rows are indistinguishable from the seeded ones; quantity and
	ratio start at 0 because the transfer adds the quantity and must not invent a ratio."""
	item_doc = frappe.get_cached_doc("Item", target.item)
	pack_out_stage = attribute_db.get_single_value("SD YRP IPD Settings", "default_pack_out_stage")
	sales_item_price = get_sales_item_price_map(target.item)

	new_rows = {}
	for size in sizes:
		price_row = sales_item_price.get(size, {})
		new_rows[size] = target.append(
			"production_order_details",
			{
				"item_variant": get_or_create_variant(
					target.item,
					build_variant_attributes({item_doc.primary_attribute: size}, pack_out_stage, item_doc),
				),
				"quantity": 0,
				"ratio": 0,
				"mrp": 0,
				"wholesale_price": price_row.get("wholesale", 0),
				"retail_price": price_row.get("retail", 0),
			},
		)
	return new_rows


ALTERNATIVE_PPO_COPY_FIELDS = (
	"naming_series",
	"fabric",
	"dia",
	"gsm",
	"delivery_date",
	"posting_date",
	"lead_time_given",
	"dont_deliver_after",
	"production_term",
	"comments",
	"skip_box_sticker_print",
)


def build_quantity_transfer_history_rows(
	source,
	target,
	changes,
	request,
	approved_by,
	approved_on,
):
	"""Build matching size-wise audit rows for the source and destination PPOs.

	The source Production Order details remain the original sales-order snapshot. Its
	`Reduced` history rows therefore carry the operational before/after quantity, while
	the destination rows carry the persisted before/after addition.
	"""
	transfer_reference = request.get("transfer_reference") or frappe.generate_hash(length=10)
	source_rows_by_size = get_rows_by_size(source)
	source_history = []
	target_history = []

	common = {
		"transfer_reference": transfer_reference,
		"requested_by": request.get("requested_user"),
		"requested_on": request.get("requested_on"),
		"approved_by": approved_by,
		"approved_on": approved_on,
		"reason": request.get("reason"),
	}

	for change in changes:
		size = _attribute_value(change["size"])
		quantity = flt(change["qty"])
		source_quantity = flt(change.get("source_qty", quantity))
		target_quantity = flt(change.get("target_qty", quantity))
		source_row = source_rows_by_size.get(size)
		source_before = flt(
			change["source_old_qty"]
			if "source_old_qty" in change
			else source_row.quantity
			if source_row
			else 0
		)
		source_after = flt(
			change["source_new_qty"] if "source_new_qty" in change else source_before - source_quantity
		)
		if not source_row or source_before < source_quantity:
			frappe.throw(
				f"Source quantity for size {size} changed while approval was pending. Create a new transfer request"
			)
		source_history.append(
			{
				**common,
				"movement": "Reduced",
				"counterpart_production_order": target.name,
				"size": size,
				"quantity": source_quantity,
				"quantity_before": source_before,
				"quantity_after": source_after,
			}
		)
		target_history.append(
			{
				**common,
				"movement": "Added",
				"counterpart_production_order": source.name,
				"size": size,
				"quantity": target_quantity,
				"quantity_before": flt(change["old_qty"]),
				"quantity_after": flt(change["new_qty"]),
			}
		)

	return source_history, target_history


def append_quantity_transfer_history(
	source,
	target,
	changes,
	request,
	approved_by,
	approved_on,
):
	"""Persist the paired audit rows without resaving either submitted parent."""
	source_history, target_history = build_quantity_transfer_history_rows(
		source,
		target,
		changes,
		request,
		approved_by,
		approved_on,
	)
	for parent, rows in ((source, source_history), (target, target_history)):
		for values in rows:
			parent.append("quantity_transfer_history", values).db_insert()
		frappe.clear_document_cache("YRP Production Order", parent.name)
