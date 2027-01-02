"""Received Dias of a lot's cloth, from its Actual Dia Conversions."""

import frappe
from frappe.utils import flt
from yrp.attribute_links import value as attribute_value
from yrp.utils import get_variant_attr_details
from yrp.yrp.doctype.yrp_item.yrp_item import get_or_create_variant, get_parent_item

from essdee_yrp.cutting.cloth_substitution import split_required_weight
from essdee_yrp.essdee_yrp.doctype.sd_yrp_ipd_settings.sd_yrp_ipd_settings import (
	get_colour_attribute,
	get_dia_attribute,
)
from essdee_yrp.fabric_substitution import build_lot_fabric_substitutions


class ReceivedDias:
	"""Cloth variants a lot received in place of each planned variant."""

	def __init__(self, lot):
		self.by_variant = {}
		self.by_greige = {}
		self.dia_attribute = get_dia_attribute()
		self.colour_attribute = get_colour_attribute()
		greige = attribute_value(
			frappe.db.get_single_value("SD YRP IPD Settings", "default_knitting_output_colour")
		)
		for mapping in build_lot_fabric_substitutions(lot)["mappings"]:
			planned = mapping["from_item_variant"]
			add_received(self.by_variant.setdefault(planned, {}), mapping["actual"], "item_variant")
			attributes = get_variant_attr_details(planned)
			if attributes.get(self.colour_attribute) == greige and not has_dia_change(mapping):
				key = (get_parent_item(planned), attributes.get(self.dia_attribute))
				add_received(self.by_greige.setdefault(key, {}), mapping["actual"], "dia")

	def get_variants(self, planned):
		"""``{received variant: received quantity}`` for a planned variant; empty when nothing is recorded."""
		if planned in self.by_variant:
			return self.by_variant[planned]
		attributes = get_variant_attr_details(planned)
		item = get_parent_item(planned)
		dias = self.by_greige.get((item, attributes.get(self.dia_attribute))) or {}
		return {
			get_or_create_variant(item, {**attributes, self.dia_attribute: dia}): quantity
			for dia, quantity in dias.items()
		}


def add_received(received, actual_rows, fieldname):
	for row in actual_rows:
		if row.get(fieldname):
			received[row[fieldname]] = flt(received.get(row[fieldname])) + flt(row["received_qty"])


def has_dia_change(mapping):
	"""A compacting Dia change makes the knitted Dia different from the cutting Dia."""
	ipd = frappe.get_cached_doc("YRP Item Production Detail", mapping["production_detail"])
	return bool(ipd.get("compacting_dia_details"))


def apply_received_dias(lot, rows):
	"""Replace each planned cloth row by its received Dias, sharing the quantity by what was received."""
	received_dias = ReceivedDias(lot)
	result = {}
	for row in rows:
		received = received_dias.get_variants(row["item_variant"]) or {row["item_variant"]: 1}
		shares = split_required_weight(row["qty"], list(received.values()))
		for item_variant, qty in zip(received, shares, strict=True):
			key = (item_variant, row.get("fabric_type") or "", frappe.as_json(row.get("set_combination")))
			if key in result:
				result[key]["qty"] = flt(result[key]["qty"] + qty, 3)
			else:
				result[key] = {**row, "item_variant": item_variant, "qty": qty}
	return list(result.values())
