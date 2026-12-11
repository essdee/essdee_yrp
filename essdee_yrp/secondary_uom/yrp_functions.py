from collections import defaultdict
from itertools import groupby

import frappe
from frappe.utils import flt
from yrp.attribute_links import value as _attribute_value
from yrp.stock import save_stock_items, uom
from yrp.yrp.doctype.yrp_goods_received_note.yrp_goods_received_note import (
	_find_matching_purchase_order_item,
)

from essdee_yrp.secondary_uom.rule import (
	add_secondary_quantities,
	apply_secondary_quantities,
	get_item_secondary_uoms,
	read_secondary_quantities,
	set_secondary_quantities,
)


# ---- yrp.stock.uom ----------------------------------------------------------
def apply_item_uom(row, item_field="item_variant"):
	"""Overwrite supported UOM fields on a transaction child row."""
	item_variant = row.get(item_field)
	if not item_variant:
		return frappe._dict()

	details = uom.resolve_item_uom(item_variant)
	for fieldname in ("uom", "stock_uom", "conversion_factor"):
		if row.meta.get_field(fieldname):
			row.set(fieldname, details.get(fieldname))
	if row.meta.get_field("secondary_uom"):
		apply_secondary_quantities(row, details.secondary_rule)
	return details


# ---- yrp.stock.save_stock_items -------------------------------------------
def get_stage_secondary_rule(attr_details, variant_attributes):
	"""The Item's secondary rule, or its stage's rule when the Item has a Dependent Attribute."""
	dependent_attribute = attr_details.get("dependent_attribute")
	if not dependent_attribute:
		return attr_details.get("secondary_uoms")
	stages = (attr_details.get("dependent_attribute_details") or {}).get("attr_list") or {}
	return (stages.get(variant_attributes.get(dependent_attribute)) or {}).get("secondary_uoms")


def _set_cell_secondary_uom(cell, source, offered_uom):
	shown_uom = save_stock_items.get_shown_secondary_uom(source, offered_uom)
	if shown_uom:
		cell["secondary_uom"] = shown_uom
		cell["secondary_quantities"] = read_secondary_quantities(source)
	else:
		cell.pop("secondary_uom", None)
		cell.pop("secondary_quantities", None)


def group_items_for_ui(child_rows, parent_doctype, *, config=None):
	"""Convert flat child rows into the nested grouped structure the Vue editor expects.

	Example transformation:

	Flat (from child table — 3 rows):
	  row_index=0, item="T-Shirt-Red-S",  qty=10, lot="LOT-001"
	  row_index=0, item="T-Shirt-Red-M",  qty=20, lot="LOT-001"   (same row_index = same logical item)
	  row_index=1, item="Jeans-Blue-32",   qty=5,  lot="LOT-002"

	Grouped (for Vue editor — 2 groups):
	  [
	    {
	      primary_attribute: "Size",
	      items: [{
	        name: "T-Shirt",
	        dimensions: {lot: "LOT-001"},
	        attributes: {Colour: "Red"},
	        values: {S: {qty: 10}, M: {qty: 20}},
	      }],
	    },
	    {
	      items: [{
	        name: "Jeans",
	        dimensions: {lot: "LOT-002"},
	        attributes: {Colour: "Blue"},
	        values: {default: {qty: 5}},
	      }],
	    },
	  ]

	Key concept:
	  - row_index groups variants of the SAME logical item (all sizes of T-Shirt Red share row_index=0)
	  - table_index positions the attribute-group in the editor
	"""
	if not child_rows:
		return []

	config = config or save_stock_items._get_map_config(parent_doctype)
	item_field = config["item_field"]
	qty_field = config["qty_field"]
	child_doctype = config.get("child_doctype")
	value_fields = config.get("value_fields") or []
	entry_fields = save_stock_items._get_entry_fields(parent_doctype, config)
	empty_value_fields = save_stock_items._empty_value_fields(value_fields, child_doctype)

	# Normalise to dicts
	rows = []
	for idx, r in enumerate(child_rows):
		d = dict(r) if isinstance(r, dict) else r.as_dict()
		# A NULL row_index survives as_dict(), so setdefault alone never fires.
		# Indexless rows (created programmatically) must each stay their OWN
		# logical row — collapsing them into one "" bucket rendered only the
		# bucket's first variant and silently dropped the rest on re-save.
		if d.get("row_index") in (None, ""):
			d["row_index"] = f"__auto__{idx}"
		d["_original_order"] = idx
		rows.append(d)

	dim_fields = save_stock_items.get_dimension_fieldnames()
	dimension_fields = [
		fieldname for fieldname in dim_fields if save_stock_items._child_has_field(child_doctype, fieldname)
	]

	def _row_group_key(row):
		value = row.get("row_index")
		if value is None or value == "":
			return ""
		return str(value)

	def _dimension_group_key(row):
		# A logical size row can legitimately be split across stock dimensions
		# (most visibly Accepted + a mistake Received Type in a GRN).  Keep those
		# splits as separate editor entries even when their saved row_index is the
		# same; the Vue GRN editor will then recombine them as labelled splits.
		return tuple(str(row.get(fieldname) or "") for fieldname in dimension_fields)

	def _row_group_sort_key(row):
		value = _row_group_key(row)
		if value.isdigit():
			return (0, "", int(value))
		prefix, separator, suffix = value.rpartition("-")
		if separator and suffix.isdigit():
			return (1, prefix, int(suffix))
		return (2, value, 0)

	# `row_index` is a Data field, so numeric indexes return as strings.
	# Natural ordering keeps 2 before 10 and fabric indexes fc-2 before fc-10.
	rows.sort(
		key=lambda r: (
			_row_group_sort_key(r),
			_dimension_group_key(r),
			r.get("_original_order") or 0,
		)
	)

	item_details = []  # final output — list of groups

	# Cache per parent item
	_attr_cache = {}

	def _get_attr_details(parent_item):
		if parent_item not in _attr_cache:
			from yrp.yrp.doctype.yrp_item.yrp_item import get_attribute_details

			_attr_cache[parent_item] = get_attribute_details(parent_item)
		return _attr_cache[parent_item]

	variant_rows = save_stock_items._stock_variant_reader([row.get(item_field) for row in rows])

	def _variant_attrs(variant, attr_names):
		out = {}
		for row in variant_rows(variant):
			if row.attribute in attr_names:
				out[row.attribute] = _attribute_value(row.attribute_value)
		return out

	# Codes missing here (case or padding variants, absent Items) use get_parent_item below.
	_parent_cache = save_stock_items._get_parent_items(row.get(item_field) for row in rows)

	def _logical_entries(variants):
		"""Split one saved index bucket so distinct items never share an editor entry.

		Saved documents can carry the same row_index on unrelated rows. Only
		primary-attribute variants of one item with identical other attributes
		belong together; every other row keeps its own entry.
		"""
		from yrp.yrp.doctype.yrp_item.yrp_item import get_parent_item

		entries = []
		for row in variants:
			if row[item_field] not in _parent_cache:
				_parent_cache[row[item_field]] = get_parent_item(row[item_field])
			parent_item = _parent_cache[row[item_field]]
			if not parent_item:
				continue
			attr_details = _get_attr_details(parent_item)
			primary = (
				attr_details.get("primary_attribute") if attr_details.get("primary_attribute_values") else ""
			)
			attrs = _variant_attrs(row[item_field], [*(attr_details.get("attributes") or []), primary])
			primary_value = attrs.pop(primary, "")
			identity = (parent_item, tuple(sorted(attrs.items())))
			target = next(
				(
					entry
					for entry in entries
					if primary
					and entry["identity"] == identity
					and primary_value not in entry["primary_values"]
				),
				None,
			)
			if target is None:
				target = {
					"identity": identity,
					"attr_details": attr_details,
					"rows": [],
					"primary_values": set(),
				}
				entries.append(target)
			target["rows"].append(row)
			target["primary_values"].add(primary_value)
		return [(entry["identity"][0], entry["attr_details"], entry["rows"]) for entry in entries]

	def _with_saved_primary_values(attr_details, variants):
		"""Add primary values a saved variant uses but the Item no longer lists, so no row is hidden."""
		primary = attr_details.get("primary_attribute")
		listed = list(attr_details.get("primary_attribute_values") or [])
		if not primary or not listed:
			return attr_details
		saved = [_variant_attrs(row[item_field], [primary]).get(primary, "") for row in variants]
		extra = list(dict.fromkeys(value for value in saved if value and value not in listed))
		if not extra:
			return attr_details
		return {**attr_details, "primary_attribute_values": [*listed, *extra]}

	# Group consecutive rows by row_index and stock dimensions. table_index is
	# not a row boundary: migrated and matrix-normalised rows keep one
	# table_index per size, and _logical_entries already splits distinct items.
	# groupby returns (key, iterator). The iterator MUST be consumed immediately
	# (with list()) because it becomes invalid on the next iteration.
	for _bucket, bucket_rows in groupby(
		rows,
		lambda row: (_row_group_key(row), _dimension_group_key(row)),
	):
		for parent_item, attr_details, variants in _logical_entries(list(bucket_rows)):
			first = variants[0]
			attr_details = _with_saved_primary_values(attr_details, variants)

			# Non-primary attributes for this item entry
			all_attrs = list(attr_details.get("attributes") or [])
			if attr_details.get("primary_attribute"):
				all_attrs_with_primary = [*all_attrs, attr_details["primary_attribute"]]
			else:
				all_attrs_with_primary = all_attrs

			first_variant_attrs = _variant_attrs(first[item_field], all_attrs_with_primary)

			# Collect dimension values from the first row
			dimensions = {
				fn: first.get(fn) for fn in dim_fields if save_stock_items._child_has_field(child_doctype, fn)
			}

			# Build the item entry
			item_entry = {
				"name": parent_item,
				"dimensions": dimensions,
				"attributes": {a: first_variant_attrs.get(a, "") for a in all_attrs},
				"primary_attribute": attr_details.get("primary_attribute") or "",
				"values": {},
				"default_uom": first.get("uom") or attr_details.get("default_uom") or "",
			}
			item_entry.update(save_stock_items._copy_supported_fields(first, entry_fields, child_doctype))
			secondary_rule = get_stage_secondary_rule(attr_details, first_variant_attrs)
			offered_uom = save_stock_items.get_offered_secondary_uom(
				config,
				first,
				secondary_rule.get("primary") if secondary_rule else attr_details.get("secondary_uom"),
			)
			item_entry["secondary_uom"] = save_stock_items.get_shown_secondary_uom(first, offered_uom)
			item_entry["secondary_uoms"] = secondary_rule if offered_uom else None
			has_cell_secondary_uom = "secondary_uom" in value_fields

			# Populate values
			if attr_details.get("primary_attribute") and attr_details.get("primary_attribute_values"):
				primary = attr_details["primary_attribute"]
				# Pad missing primary values with fieldtype-correct empties. Link/Data
				# fields such as Secondary UOM must stay blank, never the numeric 0.
				padded_qty = None if config.get("blank_uncounted_cells") else 0
				for pv in attr_details["primary_attribute_values"]:
					item_entry["values"][pv] = {"qty": padded_qty, **empty_value_fields}
				# Fill actual values from variants (multiple rows share same row_index)
				for variant_row in variants:
					v_attrs = _variant_attrs(variant_row[item_field], [primary])
					pv = v_attrs.get(primary, "")
					if pv and pv in item_entry["values"]:
						value_detail = {"qty": variant_row.get(qty_field) or 0}
						value_detail.update(
							save_stock_items._copy_value_fields(
								variant_row, value_fields, child_doctype, parent_doctype
							)
						)
						if has_cell_secondary_uom:
							_set_cell_secondary_uom(value_detail, variant_row, offered_uom)
						item_entry["values"][pv] = value_detail
			else:
				value_detail = {"qty": first.get(qty_field) or 0}
				value_detail.update(
					save_stock_items._copy_value_fields(first, value_fields, child_doctype, parent_doctype)
				)
				if has_cell_secondary_uom:
					_set_cell_secondary_uom(value_detail, first, offered_uom)
				item_entry["values"]["default"] = value_detail

			# Find or create a matching attribute-group
			grp_index = save_stock_items._get_item_group_index(item_details, attr_details)
			if grp_index == -1:
				item_details.append(
					{
						"attributes": attr_details.get("attributes") or [],
						"primary_attribute": attr_details.get("primary_attribute") or "",
						"dependent_attribute": attr_details.get("dependent_attribute") or "",
						"dependent_attribute_details": attr_details.get("dependent_attribute_details") or {},
						"primary_attribute_values": attr_details.get("primary_attribute_values") or [],
						"items": [item_entry],
					}
				)
			else:
				item_details[grp_index]["items"].append(item_entry)

	return item_details


# ---- yrp Goods Received Note ------------------------------------------------
def _purchase_receipt_splits(source, existing_rows):
	"""Retain each saved split while refreshing source-owned receipt values."""
	if not existing_rows:
		return [source]
	fieldnames = [
		*save_stock_items.get_dimension_fieldnames(),
		"secondary_qty",
		"secondary_uom",
		"secondary_quantities",
		"freight_amount",
		"comments",
	]
	rows = []
	for existing in existing_rows:
		row = {**source, "quantity": flt(existing.get("quantity"))}
		row.update({fieldname: existing.get(fieldname) for fieldname in fieldnames})
		row["stock_qty"] = row["quantity"] * flt(source.get("conversion_factor") or 1)
		rows.append(row)
	return rows


def _existing_purchase_receipt_rows(po, existing_rows):
	dimensions = save_stock_items.get_dimension_fieldnames()
	rows = defaultdict(dict)
	for row in existing_rows or []:
		target = _find_matching_purchase_order_item(po.items, row)
		if not target:
			continue
		key = tuple(row.get(fieldname) or "" for fieldname in dimensions)
		if key not in rows[target.name]:
			rows[target.name][key] = {
				**(dict(row) if isinstance(row, dict) else row.as_dict()),
				"quantity": 0,
				"freight_amount": 0,
			}
		else:
			add_secondary_quantities(rows[target.name][key], row)
		for fieldname in ("quantity", "freight_amount"):
			rows[target.name][key][fieldname] += flt(row.get(fieldname))
	return {name: list(splits.values()) for name, splits in rows.items()}


def _carry_saved_secondary_quantities(rows, saved_rows):
	"""Put the draft's saved secondary qty back on the rebuilt Work Order receipt rows."""

	def key(row):
		return (row.get("ref_docname"), row.get("item_variant"), row.get("received_type") or "")

	saved = {}
	for row in saved_rows or []:
		totals = saved.setdefault(key(row), {})
		for entry in read_secondary_quantities(row):
			if flt(entry["qty"]):
				totals[entry["uom"]] = totals.get(entry["uom"], 0) + flt(entry["qty"])
	for row in rows:
		if totals := saved.get(key(row)):
			set_secondary_quantities(row, [{"uom": uom, "qty": qty} for uom, qty in totals.items()])


# ---- yrp Item ---------------------------------------------------------------
def _add_stage_secondary_uoms(item, dependent_details):
	"""Put each stage's secondary rule on its stage; return the first stage rule that has a UOM."""
	rules = []
	for stage, details in dependent_details["attr_list"].items():
		rule = get_item_secondary_uoms(item, stage)
		details["secondary_uoms"] = rule.as_dict()
		rules.append(rule)
	return next((rule for rule in rules if rule.uoms), get_item_secondary_uoms(item))


def _set_variant_secondary_uoms(template, variant):
	"""Variants carry no Dependent Attribute, so they keep only their own stage's rows, unstaged."""
	if not template.get("dependent_attribute"):
		return
	stage = variant.dependent_attribute_value
	rows = template.get("secondary_uoms") or []
	own = [row for row in rows if stage and row.get("stage") == stage]
	variant.set("secondary_uoms", [])
	for row in own or [row for row in rows if not row.get("stage")]:
		variant.append(
			"secondary_uoms", {"uom": row.uom, "is_default": row.is_default, "is_mandatory": row.is_mandatory}
		)
