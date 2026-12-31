"""Validate and apply inline partial-transfer quantity edits on Complete Transfer Stock Entries."""

from __future__ import annotations

import json

import frappe
from frappe import _
from frappe.utils import flt
from yrp.stock.dimensions import get_dimension_fieldnames

from essdee_yrp.secondary_uom.editor import ungroup_items_from_ui
from essdee_yrp.secondary_uom.rule import get_variant_secondary_uoms, read_secondary_quantities

QTY_PRECISION = 3
QTY_TOLERANCE = 0.0005


def _secondary_map(entries, allowed_uoms) -> dict[str, float]:
	result = {}
	if isinstance(entries, str):
		entries = frappe.parse_json(entries) or []
	for entry in entries or []:
		if not isinstance(entry, dict):
			continue
		uom = (entry.get("uom") or "").strip()
		if not uom or (allowed_uoms and uom not in allowed_uoms):
			continue
		qty = flt(entry.get("qty"), QTY_PRECISION)
		if qty < -QTY_TOLERANCE:
			frappe.throw(_("Actual {0} quantity cannot be negative.").format(uom))
		result[uom] = flt(result.get(uom, 0.0) + max(qty, 0.0), QTY_PRECISION)
	return result


def validate_dc_completion_row_secondary(
	source_row,
	actual_secondary,
	item_variant: str | None = None,
	*,
	source_label: str = "DC",
	warehouses=None,
) -> None:
	"""Validate Manage Stock secondary UOMs on a partial or full Completion row."""
	variant = item_variant or (source_row.get("item_variant") if source_row else None)
	if not variant:
		return
	rule = get_variant_secondary_uoms(variant)
	if warehouses is not None:
		rule = rule.for_warehouses(*warehouses)
	if not rule.has_mandatory:
		return
	allowed = set(rule.mandatory)
	source_sec = _secondary_map(read_secondary_quantities(source_row) if source_row else [], allowed)
	actual_sec = _secondary_map(actual_secondary, allowed)
	second_doc = "Goods Received Note" if source_label == "GRN" else "Delivery Challan"
	if not any(actual_sec.get(uom, 0.0) > QTY_TOLERANCE for uom in rule.mandatory):
		frappe.throw(
			_("{0}: enter Secondary Qty greater than zero in {1}.").format(
				variant, _(" or ").join(rule.mandatory)
			),
			title=_("Secondary Qty Required"),
		)
	for uom in rule.mandatory:
		src_u = source_sec.get(uom, 0.0)
		actual_u = actual_sec.get(uom, 0.0)
		if src_u > QTY_TOLERANCE and actual_u > src_u + QTY_TOLERANCE:
			frappe.throw(
				_(
					"{0}: {1} quantity ({2:g}) exceeds {3} {1} ({4:g}). "
					"Create a second {5} for the extra {1}."
				).format(variant, uom, actual_u, source_label, src_u, second_doc),
				title=_("Second {0} Required").format(second_doc),
			)


def _source_items_for_completion(doc) -> tuple[dict, str]:
	against = doc.get("against")
	against_id = doc.get("against_id")
	if not against_id:
		return {}, "DC"
	if against == "YRP Delivery Challan":
		dc_doc = frappe.get_doc("YRP Delivery Challan", against_id)
		return {row.name: row for row in (dc_doc.get("items") or [])}, "DC"
	if against == "YRP Goods Received Note":
		grn_doc = frappe.get_doc("YRP Goods Received Note", against_id)
		items = {row.name: row for row in (grn_doc.get("items") or [])}
		for row in grn_doc.get("sd_loose_piece_items") or []:
			items[row.name] = row
		return items, "GRN"
	return {}, "DC"


def _pending_qty_for_row(source_row, source_label: str, fallback_qty: float) -> float:
	if not source_row:
		return flt(fallback_qty, QTY_PRECISION)
	if source_label == "GRN":
		return flt(
			flt(source_row.get("quantity")) - flt(source_row.get("ste_received_quantity")),
			QTY_PRECISION,
		)
	return flt(
		flt(source_row.get("delivered_quantity")) - flt(source_row.get("ste_delivered_quantity")),
		QTY_PRECISION,
	)


def _normalize_secondary_entries(entries) -> list[dict]:
	if isinstance(entries, str):
		entries = frappe.parse_json(entries) or []
	out = []
	for entry in entries or []:
		if not isinstance(entry, dict):
			continue
		uom = (entry.get("uom") or "").strip()
		qty = flt(entry.get("qty"), QTY_PRECISION)
		if qty < -QTY_TOLERANCE:
			frappe.throw(_("Actual {0} quantity cannot be negative.").format(uom or "secondary"))
		if uom and qty > QTY_TOLERANCE:
			out.append({"uom": uom, "qty": qty})
	return out


def apply_completion_weight_edits(doc, item_details) -> bool:
	"""Apply partial-transfer quantities from the Complete Transfer UI onto a draft Completion Stock Entry.

	Supports both DC Completion and GRN Completion:
	- Each row's quantity must be in ``[0, pending]`` (cannot exceed remaining pending Transit quantity).
	- Rows set to ``0`` are omitted from this Stock Entry so they stay pending in Transit for a later transfer.
	- At least one row must have a positive quantity.
	- Managed secondary UOMs may be adjusted proportionally for partial transfers.
	Returns True if any row was modified or removed.
	"""
	if not item_details:
		return False

	dim_fields = list(get_dimension_fieldnames())
	requested_rows = ungroup_items_from_ui(item_details, "YRP Stock Entry", keep_zero=True)
	if not requested_rows:
		return False

	by_key: dict[tuple, list[dict]] = {}
	for req in requested_rows:
		key = (req.get("item"), *(req.get(fn) or "" for fn in dim_fields))
		by_key.setdefault(key, []).append(req)

	source_items, source_label = _source_items_for_completion(doc)

	changed = False
	kept_rows = []
	for row in doc.get("items") or []:
		key = (row.get("item"), *(row.get(fn) or "" for fn in dim_fields))
		candidates = by_key.get(key) or []
		if not candidates:
			kept_rows.append(row)
			continue
		req = candidates.pop(0)
		actual_qty = flt(req.get("qty"), QTY_PRECISION)
		if actual_qty < -QTY_TOLERANCE:
			frappe.throw(
				_("Row {0}: Received quantity for {1} cannot be negative.").format(
					row.idx, row.get("item")
				)
			)

		source_row = source_items.get(row.get("against_id_detail"))
		pending_qty = _pending_qty_for_row(source_row, source_label, flt(row.get("qty")))
		if actual_qty > pending_qty + QTY_TOLERANCE:
			frappe.throw(
				_(
					"Row {0}: Received quantity ({1:g}) for {2} exceeds remaining pending Transit quantity ({3:g})."
				).format(row.idx, actual_qty, row.get("item"), pending_qty)
			)

		if actual_qty <= QTY_TOLERANCE:
			# Omit 0-qty row so it remains pending in Transit for a subsequent partial transfer.
			changed = True
			continue

		has_sec_field = "secondary_quantities" in req or "secondary_uom" in req or "secondary_qty" in req
		actual_sec = req.get("secondary_quantities")
		if actual_sec is None and req.get("secondary_uom"):
			actual_sec = [{"uom": req.get("secondary_uom"), "qty": flt(req.get("secondary_qty"))}]
		if has_sec_field:
			validate_dc_completion_row_secondary(
				source_row,
				actual_sec or [],
				item_variant=row.get("item"),
				source_label=source_label,
				warehouses=(doc.get("from_warehouse"), doc.get("to_warehouse")),
			)
			normalized_new = _normalize_secondary_entries(actual_sec or [])
			normalized_old = _normalize_secondary_entries(row.get("secondary_quantities"))
			if normalized_new != normalized_old:
				row.secondary_quantities = json.dumps(normalized_new) if normalized_new else None
				row.secondary_uom = normalized_new[0]["uom"] if normalized_new else None
				row.secondary_qty = normalized_new[0]["qty"] if normalized_new else 0
				changed = True

		if abs(actual_qty - flt(row.get("qty"), QTY_PRECISION)) > QTY_TOLERANCE:
			row.qty = actual_qty
			changed = True

		kept_rows.append(row)

	if not kept_rows:
		frappe.throw(_("Enter a quantity greater than zero for at least one item."))

	if changed:
		for idx, row in enumerate(kept_rows, start=1):
			row.idx = idx
		doc.items = kept_rows
		# Prevent YRPStockEntry.before_validate from wiping against_id_detail / secondary_quantities.
		doc.item_details = None
	return changed


apply_dc_completion_weight_edits = apply_completion_weight_edits
