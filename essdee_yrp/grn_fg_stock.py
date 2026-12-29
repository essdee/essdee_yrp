"""Create SD YRP FG Stock Entry automatically when a GRN is submitted with saved FG Stock details."""

from __future__ import annotations

import json
from collections.abc import Mapping

import frappe
from frappe import _
from frappe.utils import cint, flt, nowdate, nowtime
from yrp.stock.dimensions import get_dimension_fieldnames
from yrp.stock.save_stock_items import _resolve_or_create_variant
from yrp.stock.uom import apply_item_uom

from essdee_yrp.essdee_yrp.doctype.sd_yrp_fg_stock_entry.sd_yrp_fg_stock_entry import (
	_validate_warehouse_user,
)

FG_STOCK_PAYLOAD_FIELD = "sd_fg_stock_entry_payload"
FG_STOCK_LINK_FIELD = "sd_fg_stock_entry"
QTY_TOLERANCE = 1e-6

GRN_SOURCE_TABLES = (
	("YRP Goods Received Note Item", "items"),
	("SD YRP GRN Loose Piece Item", "sd_loose_piece_items"),
)


def has_fg_stock_fields(doc) -> bool:
	meta = getattr(doc, "meta", None) or frappe.get_meta("YRP Goods Received Note")
	return bool(meta.get_field(FG_STOCK_PAYLOAD_FIELD) and meta.get_field(FG_STOCK_LINK_FIELD))


def can_create_fg_stock(doc) -> bool:
	"""Regular draft GRNs may configure an SD YRP FG Stock Entry when the user has permission."""
	if not doc or not has_fg_stock_fields(doc):
		return False
	if cint(doc.get("docstatus")) != 0:
		return False
	if doc.get("against") != "YRP Work Order" or not doc.get("against_id"):
		return False
	for flag in (
		"is_return",
		"is_rework",
		"includes_packing",
		"cutting_laysheet",
		"cut_panel_movement",
		"from_closed_wo_sewing_details",
		"from_finishing",
	):
		if doc.get(flag):
			return False
	return bool(
		frappe.has_permission("SD YRP FG Stock Entry", "create")
		and frappe.has_permission("SD YRP FG Stock Entry", "submit")
		and frappe.has_permission("YRP Stock Entry", "create")
		and frappe.has_permission("YRP Stock Entry", "submit")
	)


def parse_fg_stock_payload(value) -> dict | None:
	if value in (None, "", "null"):
		return None
	if isinstance(value, str):
		try:
			value = frappe.parse_json(value)
		except Exception:
			return None
	if not isinstance(value, Mapping):
		return None
	return dict(value)


def normalize_and_validate_fg_stock_payload(value) -> dict | None:
	"""Validate popup FG Stock payload; return None when cleared, else normalized dict."""
	payload = parse_fg_stock_payload(value)
	if not payload:
		return None

	warehouse = (payload.get("warehouse") or "").strip()
	if not warehouse:
		frappe.throw(_("FG Stock: Warehouse is required."))
	if not frappe.db.exists("Warehouse", warehouse):
		frappe.throw(_("FG Stock: Warehouse {0} does not exist.").format(warehouse))

	posting_date = (payload.get("posting_date") or "").strip()
	if not posting_date:
		frappe.throw(_("FG Stock: Posting Date is required."))

	posting_time = (payload.get("posting_time") or "").strip()
	if not posting_time:
		frappe.throw(_("FG Stock: Posting Time is required."))

	raw_items = payload.get("items") or []
	if isinstance(raw_items, str):
		raw_items = frappe.parse_json(raw_items) or []

	items = []
	for idx, row in enumerate(raw_items, start=1):
		if not isinstance(row, Mapping):
			continue
		qty = flt(row.get("qty"))
		if qty < 0:
			frappe.throw(_("FG Stock row {0}: Quantity cannot be negative.").format(idx))
		if qty <= 0:
			continue
		item_variant = (row.get("item_variant") or "").strip()
		item = (row.get("item") or "").strip()
		if not item_variant and not item:
			frappe.throw(_("FG Stock row {0}: Item is required.").format(idx))
		attributes = row.get("attributes") or {}
		if isinstance(attributes, str):
			attributes = frappe.parse_json(attributes) or {}
		items.append(
			{
				"item": item,
				"item_variant": item_variant,
				"label": (row.get("label") or item_variant or item).strip(),
				"attributes": dict(attributes) if isinstance(attributes, Mapping) else {},
				"lot": (row.get("lot") or "").strip(),
				"received_type": (row.get("received_type") or "").strip(),
				"uom": (row.get("uom") or "").strip(),
				"rate": flt(row.get("rate")),
				"qty": qty,
			}
		)

	if not items:
		frappe.throw(_("FG Stock: Enter a quantity greater than zero for at least one item."))

	return {
		"warehouse": warehouse,
		"posting_date": posting_date,
		"posting_time": posting_time,
		"supplier": (payload.get("supplier") or "").strip(),
		"lot": (payload.get("lot") or "").strip(),
		"dc_number": (payload.get("dc_number") or "").strip(),
		"received_by": (payload.get("received_by") or "").strip(),
		"comments": (payload.get("comments") or "").strip(),
		"items": items,
	}


def serialize_fg_stock_payload(payload: dict | None) -> str | None:
	if not payload:
		return None
	return json.dumps(payload, separators=(",", ":"), sort_keys=True)


def _resolve_fg_item_variant(row: Mapping) -> str:
	variant = (row.get("item_variant") or "").strip()
	if variant and frappe.db.exists("Item", variant):
		return variant
	parent_item = (row.get("item") or "").strip()
	if not parent_item:
		frappe.throw(_("FG Stock item is missing."))
	attributes = row.get("attributes") or {}
	return _resolve_or_create_variant(parent_item, dict(attributes))


def _grn_source_warehouse(grn) -> str:
	if cint(grn.get("is_internal_unit")):
		warehouse = frappe.db.get_single_value("YRP Stock Settings", "transit_warehouse")
		if not warehouse:
			frappe.throw(_("Transit Warehouse must be set in YRP Stock Settings."))
		return warehouse
	warehouse = grn.get("to_warehouse")
	if not warehouse:
		frappe.throw(_("To Warehouse is required on Goods Received Note {0}.").format(grn.name))
	return warehouse


def _allocate_fg_items_against_grn(grn, resolved_items: list[dict]) -> list[dict]:
	"""Match FG Stock quantities against received GRN rows so FG never exceeds GRN stock."""
	dim_fields = list(get_dimension_fieldnames())
	pool = []
	for source_doctype, table_field in GRN_SOURCE_TABLES:
		for row in grn.get(table_field) or []:
			avail = flt(row.get("quantity")) - flt(row.get("ste_received_quantity"))
			if avail <= QTY_TOLERANCE:
				continue
			dims = {fn: row.get(fn) for fn in dim_fields}
			if not dims.get("lot") and grn.get("lot"):
				dims["lot"] = grn.get("lot")
			pool.append(
				{
					"source_doctype": source_doctype,
					"row_name": row.get("name"),
					"item_variant": row.get("item_variant"),
					"remaining": avail,
					"uom": row.get("uom") or row.get("stock_uom"),
					"rate": flt(row.get("rate")),
					"lot": dims.get("lot") or "",
					"received_type": dims.get("received_type") or "",
					"dimensions": dims,
				}
			)

	allocations = []
	for item in resolved_items:
		variant = item["variant"]
		want_lot = (item.get("lot") or grn.get("lot") or "").strip()
		want_rt = (item.get("received_type") or "").strip()
		needed = flt(item["qty"])

		candidates = [entry for entry in pool if entry["item_variant"] == variant and entry["remaining"] > QTY_TOLERANCE]
		candidates.sort(
			key=lambda entry: (
				0 if (want_lot and entry["lot"] == want_lot) else 1,
				0 if (want_rt and entry["received_type"] == want_rt) else 1,
			)
		)
		for entry in candidates:
			if needed <= QTY_TOLERANCE:
				break
			take = min(needed, entry["remaining"])
			entry["remaining"] = flt(entry["remaining"] - take)
			needed = flt(needed - take)
			allocations.append(
				{
					"source_doctype": entry["source_doctype"],
					"row_name": entry["row_name"],
					"item_variant": variant,
					"qty": take,
					"uom": item.get("uom") or entry["uom"],
					"rate": flt(item.get("rate")) or entry["rate"],
					"lot": entry["lot"],
					"received_type": entry["received_type"],
					"dimensions": dict(entry["dimensions"]),
				}
			)

		if needed > QTY_TOLERANCE:
			frappe.throw(
				_(
					"FG Stock: Quantity ({0:g}) for {1} exceeds received quantity on Goods Received Note {2}."
				).format(flt(item["qty"]), variant, grn.name)
			)

	return allocations


def _create_offsetting_material_issue(grn, allocations: list[dict], payload: dict):
	"""Issue the FG quantities out of the GRN receipt warehouse/lot so stock is moved, not doubled."""
	source_warehouse = _grn_source_warehouse(grn)
	detail_meta = frappe.get_meta("YRP Stock Entry Detail")

	issue_doc = frappe.new_doc("YRP Stock Entry")
	issue_doc.purpose = "Material Issue"
	issue_doc.from_warehouse = source_warehouse
	issue_doc.edit_posting_date_and_time = 1
	issue_doc.posting_date = grn.get("posting_date") or payload.get("posting_date") or nowdate()
	issue_doc.posting_time = grn.get("posting_time") or payload.get("posting_time") or nowtime()
	issue_doc.against = "YRP Goods Received Note"
	issue_doc.against_id = grn.name
	issue_doc.comments = _("Transfer received stock from Goods Received Note {0} to FG Stock").format(grn.name)

	for alloc in allocations:
		uom = alloc.get("uom") or frappe.db.get_value("Item", alloc["item_variant"], "stock_uom")
		row = {
			"item": alloc["item_variant"],
			"qty": flt(alloc["qty"]),
			"uom": uom,
			"rate": flt(alloc.get("rate")),
			"against": alloc["source_doctype"],
			"against_id_detail": alloc["row_name"],
		}
		for fn, val in (alloc.get("dimensions") or {}).items():
			if detail_meta.get_field(fn):
				row[fn] = val
		issue_doc.append("items", row)

	issue_doc.insert()
	issue_doc.submit()
	return issue_doc


def _update_internal_grn_transfer_progress(grn, rows: list[dict], *, cancel: bool = False) -> None:
	"""Advance or roll back GRN Transit completion counters for quantities moved directly into FG Stock."""
	if not cint(grn.get("is_internal_unit")) or not rows:
		return

	sign = -1 if cancel else 1
	by_doctype = {
		doctype: {item.name: item for item in (grn.get(table_field) or [])}
		for doctype, table_field in GRN_SOURCE_TABLES
	}

	transferred_delta = 0.0
	for alloc in rows:
		source_doctype = alloc.get("source_doctype") or alloc.get("against")
		row_name = alloc.get("row_name") or alloc.get("against_id_detail")
		qty = flt(alloc.get("qty"))
		if not source_doctype or not row_name or qty <= QTY_TOLERANCE:
			continue
		grn_item = (by_doctype.get(source_doctype) or {}).get(row_name)
		if not grn_item:
			continue
		new_val = max(flt(grn_item.get("ste_received_quantity")) + sign * qty, 0.0)
		frappe.db.set_value(
			source_doctype,
			grn_item.name,
			"ste_received_quantity",
			new_val,
			update_modified=False,
		)
		grn_item.ste_received_quantity = new_val
		transferred_delta += sign * qty

	new_ste_transferred = max(flt(grn.get("ste_transferred")) + transferred_delta, 0.0)
	total = flt(grn.get("total_received_quantity")) or 0.0
	new_percent = (new_ste_transferred / total * 100.0) if total else 0.0
	new_complete = 1 if total and (new_ste_transferred + QTY_TOLERANCE) >= total else 0

	frappe.db.set_value(
		"YRP Goods Received Note",
		grn.name,
		{
			"ste_transferred": new_ste_transferred,
			"ste_transferred_percent": new_percent,
			"transfer_complete": new_complete,
		},
		update_modified=False,
	)
	grn.ste_transferred = new_ste_transferred
	grn.ste_transferred_percent = new_percent
	grn.transfer_complete = new_complete


def _get_issue_valuation_rates(issue_doc) -> dict[str, float]:
	"""Return exact per-stock-UOM landed valuation rate issued per item by the offsetting Material Issue."""
	if not issue_doc or not getattr(issue_doc, "name", None):
		return {}
	sles = frappe.get_all(
		"YRP Stock Ledger Entry",
		filters={
			"voucher_type": "YRP Stock Entry",
			"voucher_no": issue_doc.name,
			"is_cancelled": 0,
		},
		fields=["item", "qty", "stock_value_difference", "outgoing_rate", "valuation_rate"],
		limit_page_length=0,
	)
	totals: dict[str, list[float]] = {}
	fallback: dict[str, float] = {}
	for sle in sles or []:
		item = sle.get("item")
		if not item:
			continue
		qty = abs(flt(sle.get("qty")))
		val = abs(flt(sle.get("stock_value_difference")))
		if qty > QTY_TOLERANCE and val > QTY_TOLERANCE:
			bucket = totals.setdefault(item, [0.0, 0.0])
			bucket[0] += qty
			bucket[1] += val
		elif item not in fallback:
			rate = flt(sle.get("outgoing_rate")) or flt(sle.get("valuation_rate"))
			if rate > 0:
				fallback[item] = rate

	rates: dict[str, float] = {}
	for item, (qty, val) in totals.items():
		if qty > QTY_TOLERANCE and val > QTY_TOLERANCE:
			rates[item] = flt(val / qty)
	for item, rate in fallback.items():
		rates.setdefault(item, rate)
	return rates


def _uom_conversion_factor(item_variant: str, uom: str | None) -> float:
	probe = frappe._dict(item_variant=item_variant, uom=uom)
	apply_item_uom(probe, item_field="item_variant")
	return flt(probe.get("conversion_factor")) or 1.0


def create_fg_stock_entry_for_grn(grn) -> str | None:
	"""Move received GRN stock into an SD YRP FG Stock Entry without double-counting or bypassing permissions."""
	if not has_fg_stock_fields(grn) or grn.get(FG_STOCK_LINK_FIELD):
		return grn.get(FG_STOCK_LINK_FIELD)

	payload = normalize_and_validate_fg_stock_payload(grn.get(FG_STOCK_PAYLOAD_FIELD))
	if not payload:
		return None

	frappe.has_permission("SD YRP FG Stock Entry", "create", throw=True)
	frappe.has_permission("SD YRP FG Stock Entry", "submit", throw=True)
	frappe.has_permission("YRP Stock Entry", "create", throw=True)
	frappe.has_permission("YRP Stock Entry", "submit", throw=True)
	_validate_warehouse_user(payload["warehouse"])

	resolved_items = []
	for source in payload["items"]:
		variant = _resolve_fg_item_variant(source)
		uom = source.get("uom") or frappe.db.get_value("Item", variant, "stock_uom")
		resolved_items.append({**source, "variant": variant, "uom": uom})

	allocations = _allocate_fg_items_against_grn(grn, resolved_items)
	issue_doc = _create_offsetting_material_issue(grn, allocations, payload)
	_update_internal_grn_transfer_progress(grn, allocations, cancel=False)

	# Carry the exact landed stock valuation issued from the GRN lot into the FG lot
	# (not the GRN draft row's process-cost-only rate). When outgoing valuation is 0
	# (e.g. loose piece rows), pass 0 so SDYRPFGStockEntry falls back to last SLE rate.
	issue_stock_rates = _get_issue_valuation_rates(issue_doc)

	fg_doc = frappe.new_doc("SD YRP FG Stock Entry")
	fg_doc.update(
		{
			"warehouse": payload["warehouse"],
			"stock_entry": issue_doc.name,
			"posting_date": payload.get("posting_date") or grn.get("posting_date") or nowdate(),
			"posting_time": payload.get("posting_time") or grn.get("posting_time") or nowtime(),
			"supplier": payload.get("supplier") or grn.get("supplier") or "",
			"lot": payload.get("lot") or grn.get("lot") or "",
			"dc_number": payload.get("dc_number") or grn.get("dc_no") or grn.get("supplier_document_no") or "",
			"received_by": payload.get("received_by") or frappe.session.user,
			"comments": payload.get("comments") or _("Created from Goods Received Note {0}").format(grn.name),
			"consumed": 0,
		}
	)
	for idx, source in enumerate(resolved_items):
		variant = source["variant"]
		stock_rate = flt(issue_stock_rates.get(variant))
		rate = flt(stock_rate * _uom_conversion_factor(variant, source["uom"])) if stock_rate > 0 else 0.0
		row = {
			"item_variant": variant,
			"lot": source.get("lot") or fg_doc.lot or None,
			"received_type": source.get("received_type") or None,
			"qty": flt(source["qty"]),
			"uom": source["uom"],
			"rate": rate,
			"allow_zero_valuation_rate": 0 if rate > 0 else 1,
			"row": idx,
			"col": 0,
		}
		fg_doc.append("items", row)

	fg_doc.insert()
	fg_doc.submit()
	grn.db_set(FG_STOCK_LINK_FIELD, fg_doc.name, update_modified=False)
	setattr(grn, FG_STOCK_LINK_FIELD, fg_doc.name)
	return fg_doc.name


def cancel_fg_stock_entry_for_grn(grn) -> None:
	"""Cancel the linked SD YRP FG Stock Entry and its offsetting Material Issue before GRN stock reversal."""
	if not has_fg_stock_fields(grn):
		return
	fg_name = grn.get(FG_STOCK_LINK_FIELD)
	if not fg_name or not frappe.db.exists("SD YRP FG Stock Entry", fg_name):
		return

	fg_doc = frappe.get_doc("SD YRP FG Stock Entry", fg_name)
	if fg_doc.docstatus == 1:
		fg_doc.check_permission("cancel")
		fg_doc.ignore_linked_doctypes = tuple(
			{
				*tuple(getattr(fg_doc, "ignore_linked_doctypes", ()) or ()),
				"YRP Goods Received Note",
				"YRP Stock Entry",
			}
		)
		fg_doc.cancel()

	issue_ste_name = fg_doc.get("stock_entry")
	if issue_ste_name and frappe.db.exists("YRP Stock Entry", issue_ste_name):
		issue_doc = frappe.get_doc("YRP Stock Entry", issue_ste_name)
		if issue_doc.docstatus == 1:
			issue_doc.check_permission("cancel")
			issue_doc.ignore_linked_doctypes = tuple(
				{
					*tuple(getattr(issue_doc, "ignore_linked_doctypes", ()) or ()),
					"YRP Goods Received Note",
					"SD YRP FG Stock Entry",
				}
			)
			issue_doc.cancel()
			_update_internal_grn_transfer_progress(grn, list(issue_doc.get("items") or []), cancel=True)
