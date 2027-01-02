from unittest.mock import patch

import frappe
from frappe.tests import UnitTestCase

from essdee_yrp.cutting.compacting import actual_dia

MODULE = "essdee_yrp.cutting.compacting.actual_dia"


def attributes(item_variant):
	_item, dia, colour = item_variant.split("-")
	return {"Dia": dia, "Colour": colour}


def mapping(planned, *actual):
	return {
		"from_item_variant": planned,
		"production_detail": "IPD-CLOTH",
		"actual": [
			{"item_variant": variant, "dia": attributes(variant)["Dia"], "received_qty": quantity}
			for variant, quantity in actual
		],
	}


def cloth(item_variant, qty, fabric_type="Main Fabric"):
	return {"item_variant": item_variant, "qty": qty, "fabric_type": fabric_type, "set_combination": "{}"}


class TestReceivedDias(UnitTestCase):
	def apply(self, mappings, rows, compacting_dia_details=()):
		ipd = frappe._dict(compacting_dia_details=list(compacting_dia_details))
		with (
			patch(f"{MODULE}.build_lot_fabric_substitutions", return_value={"mappings": mappings}),
			patch(f"{MODULE}.get_dia_attribute", return_value="Dia"),
			patch(f"{MODULE}.get_colour_attribute", return_value="Colour"),
			patch(f"{MODULE}.attribute_value", return_value="Greige"),
			patch(f"{MODULE}.frappe.db.get_single_value", return_value="Greige"),
			patch(f"{MODULE}.frappe.get_cached_doc", return_value=ipd),
			patch(f"{MODULE}.get_variant_attr_details", side_effect=attributes),
			patch(f"{MODULE}.get_parent_item", side_effect=lambda variant: variant.split("-")[0]),
			patch(
				f"{MODULE}.get_or_create_variant",
				side_effect=lambda item, attrs: f"{item}-{attrs['Dia']}-{attrs['Colour']}",
			),
		):
			result = actual_dia.apply_received_dias("LOT-1", rows)
		return [(row["item_variant"], row["qty"]) for row in result]

	def test_planned_dia_becomes_the_received_dia(self):
		mappings = [mapping("OE-26-Navy", ("OE-28-Navy", 82.6)), mapping("OE-32-Navy", ("OE-32-Navy", 717.4))]
		rows = [cloth("OE-32-Navy", 693.632), cloth("OE-26-Navy", 81.285, "Folding Fabric")]

		self.assertEqual(self.apply(mappings, rows), [("OE-32-Navy", 693.632), ("OE-28-Navy", 81.285)])

	def test_two_received_dias_share_the_required_quantity(self):
		mappings = [mapping("OE-24-Navy", ("OE-24-Navy", 100), ("OE-32-Navy", 300))]

		self.assertEqual(
			self.apply(mappings, [cloth("OE-24-Navy", 40)]), [("OE-24-Navy", 10), ("OE-32-Navy", 30)]
		)

	def test_planned_rows_received_in_one_dia_are_added_together(self):
		mappings = [mapping("OE-26-Navy", ("OE-28-Navy", 50)), mapping("OE-28-Navy", ("OE-28-Navy", 50))]
		rows = [cloth("OE-26-Navy", 10), cloth("OE-28-Navy", 5), cloth("OE-26-Navy", 3, "Folding Fabric")]

		self.assertEqual(self.apply(mappings, rows), [("OE-28-Navy", 15), ("OE-28-Navy", 3)])

	def test_greige_knitting_dia_applies_to_the_dyed_colour(self):
		mappings = [mapping("RL-24-Greige", ("RL-26-Greige", 367.5))]

		self.assertEqual(self.apply(mappings, [cloth("RL-24-Navy", 20)]), [("RL-26-Navy", 20)])
		self.assertEqual(
			self.apply(mappings, [cloth("RL-24-Navy", 20)], compacting_dia_details=["24"]),
			[("RL-24-Navy", 20)],
		)

	def test_cloth_without_a_recorded_receipt_keeps_its_planned_dia(self):
		self.assertEqual(self.apply([], [cloth("OE-26-Navy", 20)]), [("OE-26-Navy", 20)])
