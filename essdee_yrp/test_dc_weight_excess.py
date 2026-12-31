from unittest.mock import patch

import frappe
from frappe.tests import UnitTestCase

from essdee_yrp.dc_weight_excess import (
	apply_completion_weight_edits,
	apply_dc_completion_weight_edits,
	validate_dc_completion_row_secondary,
)
from essdee_yrp.overrides.stock_entry import EssdeeYRPStockEntry
from essdee_yrp.secondary_uom.rule import SecondaryUOMs
from essdee_yrp.secondary_uom.testing import keep_secondary_stock_everywhere


def setUpModule():
	keep_secondary_stock_everywhere()


class TestDcCompletionWeightAndRateAdjustment(UnitTestCase):
	def _dc_row(self, name="DCI-1", item="FABRIC-22", delivered=10.0, done=0.0, rolls=2):
		return frappe._dict(
			name=name,
			item_variant=item,
			delivered_quantity=delivered,
			ste_delivered_quantity=done,
			uom="Kg",
			stock_uom="Kg",
			conversion_factor=1.0,
			lot="LOT-1",
			received_type="Accepted",
			secondary_quantities=f'[{{"uom":"Roll","qty":{rolls}}}]',
		)

	def _completion_doc(self, rows=None, *, purpose="DC Completion", against="YRP Delivery Challan", against_id="DC-1"):
		if rows is None:
			rows = [
				frappe._dict(
					name="STED-1",
					idx=1,
					item="FABRIC-22",
					qty=10.0,
					stock_qty=10.0,
					uom="Kg",
					stock_uom="Kg",
					conversion_factor=1.0,
					rate=1.0,
					stock_uom_rate=1.0,
					amount=10.0,
					against="YRP Delivery Challan Item",
					against_id_detail="DCI-1",
					lot="LOT-1",
					received_type="Accepted",
					secondary_quantities='[{"uom":"Roll","qty":2}]',
				)
			]
		doc = EssdeeYRPStockEntry(
			{
				"doctype": "YRP Stock Entry",
				"name": "STE-COMP-1",
				"purpose": purpose,
				"against": against,
				"against_id": against_id,
				"from_warehouse": "Seed Transit",
				"to_warehouse": "Cutting Warehouse",
				"posting_date": "2026-12-25",
				"posting_time": "10:00:00",
			}
		)
		doc.items = rows
		return doc

	def test_apply_completion_edits_supports_partial_transfer_and_proportional_secondary(self):
		rule = SecondaryUOMs([{"uom": "Roll", "is_mandatory": 1, "is_default": 0}])
		dc_doc = frappe._dict(name="DC-1", items=[self._dc_row(delivered=10.0, done=0.0, rolls=2)])
		doc = self._completion_doc()
		doc.item_details = "stale-ui-json"

		ungrouped = [
			{
				"item": "FABRIC-22",
				"qty": 6.0,
				"lot": "LOT-1",
				"received_type": "Accepted",
				"secondary_quantities": [{"uom": "Roll", "qty": 1}],
			}
		]
		with (
			patch("essdee_yrp.dc_weight_excess.get_dimension_fieldnames", return_value=["lot", "received_type"]),
			patch("essdee_yrp.dc_weight_excess.ungroup_items_from_ui", return_value=ungrouped),
			patch("essdee_yrp.dc_weight_excess.get_variant_secondary_uoms", return_value=rule),
			patch.object(frappe, "get_doc", return_value=dc_doc),
		):
			changed = apply_dc_completion_weight_edits(doc, [{"items": []}])

		self.assertTrue(changed)
		self.assertAlmostEqual(doc.items[0].qty, 6.0)
		self.assertEqual(doc.items[0].secondary_uom, "Roll")
		self.assertAlmostEqual(doc.items[0].secondary_qty, 1.0)
		self.assertIsNone(doc.item_details)

	def test_apply_completion_edits_supports_optional_secondary_uom_editing(self):
		optional_rule = SecondaryUOMs([{"uom": "Roll", "is_mandatory": 0, "is_default": 1}])
		dc_doc = frappe._dict(name="DC-1", items=[self._dc_row(delivered=10.0, done=0.0, rolls=2)])
		doc = self._completion_doc()
		ungrouped = [
			{
				"item": "FABRIC-22",
				"qty": 5.0,
				"lot": "LOT-1",
				"received_type": "Accepted",
				"secondary_quantities": [{"uom": "Roll", "qty": 1}],
			}
		]
		with (
			patch("essdee_yrp.dc_weight_excess.get_dimension_fieldnames", return_value=["lot", "received_type"]),
			patch("essdee_yrp.dc_weight_excess.ungroup_items_from_ui", return_value=ungrouped),
			patch("essdee_yrp.dc_weight_excess.get_variant_secondary_uoms", return_value=optional_rule),
			patch.object(frappe, "get_doc", return_value=dc_doc),
		):
			changed = apply_dc_completion_weight_edits(doc, [{"items": []}])

		self.assertTrue(changed)
		self.assertAlmostEqual(doc.items[0].qty, 5.0)
		self.assertEqual(doc.items[0].secondary_uom, "Roll")
		self.assertAlmostEqual(doc.items[0].secondary_qty, 1.0)

	def test_apply_completion_edits_rejects_qty_above_pending(self):
		rule = SecondaryUOMs([{"uom": "Roll", "is_mandatory": 1, "is_default": 0}])
		dc_doc = frappe._dict(name="DC-1", items=[self._dc_row(delivered=10.0, done=4.0, rolls=2)])
		doc = self._completion_doc()
		doc.items[0].qty = 6.0

		ungrouped = [
			{
				"item": "FABRIC-22",
				"qty": 7.0,
				"lot": "LOT-1",
				"received_type": "Accepted",
				"secondary_quantities": [{"uom": "Roll", "qty": 1}],
			}
		]
		with (
			patch("essdee_yrp.dc_weight_excess.get_dimension_fieldnames", return_value=["lot", "received_type"]),
			patch("essdee_yrp.dc_weight_excess.ungroup_items_from_ui", return_value=ungrouped),
			patch("essdee_yrp.dc_weight_excess.get_variant_secondary_uoms", return_value=rule),
			patch.object(frappe, "get_doc", return_value=dc_doc),
			self.assertRaisesRegex(frappe.ValidationError, "exceeds remaining pending Transit quantity"),
		):
			apply_dc_completion_weight_edits(doc, [{"items": []}])

	def test_apply_completion_edits_omits_zero_rows_and_keeps_positive_rows(self):
		rule = SecondaryUOMs([])
		dc_doc = frappe._dict(
			name="DC-1",
			items=[
				self._dc_row(name="DCI-1", item="FABRIC-22", delivered=10.0, done=0.0, rolls=0),
				self._dc_row(name="DCI-2", item="FABRIC-24", delivered=8.0, done=0.0, rolls=0),
			],
		)
		doc = self._completion_doc(
			rows=[
				frappe._dict(name="STED-1", idx=1, item="FABRIC-22", qty=10.0, against_id_detail="DCI-1", lot="LOT-1", received_type="Accepted"),
				frappe._dict(name="STED-2", idx=2, item="FABRIC-24", qty=8.0, against_id_detail="DCI-2", lot="LOT-1", received_type="Accepted"),
			]
		)
		ungrouped = [
			{"item": "FABRIC-22", "qty": 0.0, "lot": "LOT-1", "received_type": "Accepted"},
			{"item": "FABRIC-24", "qty": 5.0, "lot": "LOT-1", "received_type": "Accepted"},
		]
		with (
			patch("essdee_yrp.dc_weight_excess.get_dimension_fieldnames", return_value=["lot", "received_type"]),
			patch("essdee_yrp.dc_weight_excess.ungroup_items_from_ui", return_value=ungrouped),
			patch("essdee_yrp.dc_weight_excess.get_variant_secondary_uoms", return_value=rule),
			patch.object(frappe, "get_doc", return_value=dc_doc),
		):
			changed = apply_completion_weight_edits(doc, [{"items": []}])

		self.assertTrue(changed)
		self.assertEqual(len(doc.items), 1)
		self.assertEqual(doc.items[0].item, "FABRIC-24")
		self.assertAlmostEqual(doc.items[0].qty, 5.0)
		self.assertEqual(doc.items[0].idx, 1)

	def test_all_zero_actual_qty_is_rejected_on_completion(self):
		rule = SecondaryUOMs([{"uom": "Roll", "is_mandatory": 1, "is_default": 0}])
		dc_doc = frappe._dict(name="DC-1", items=[self._dc_row(delivered=10.0, rolls=2)])
		doc = self._completion_doc()
		ungrouped = [
			{
				"item": "FABRIC-22",
				"qty": 0.0,
				"lot": "LOT-1",
				"received_type": "Accepted",
				"secondary_quantities": [{"uom": "Roll", "qty": 0}],
			}
		]
		with (
			patch("essdee_yrp.dc_weight_excess.get_dimension_fieldnames", return_value=["lot", "received_type"]),
			patch("essdee_yrp.dc_weight_excess.ungroup_items_from_ui", return_value=ungrouped),
			patch("essdee_yrp.dc_weight_excess.get_variant_secondary_uoms", return_value=rule),
			patch.object(frappe, "get_doc", return_value=dc_doc),
			self.assertRaisesRegex(frappe.ValidationError, "greater than zero"),
		):
			apply_dc_completion_weight_edits(doc, [{"items": []}])

	def test_validate_secondary_allows_partial_and_rejects_extra_or_zero_rolls(self):
		rule = SecondaryUOMs([{"uom": "Roll", "is_mandatory": 1, "is_default": 0}])
		dc_row = self._dc_row(delivered=10.0, rolls=2)
		with patch("essdee_yrp.dc_weight_excess.get_variant_secondary_uoms", return_value=rule):
			# Partial (1 of 2 rolls) is valid
			validate_dc_completion_row_secondary(dc_row, [{"uom": "Roll", "qty": 1}], item_variant="FABRIC-22")

		with (
			patch("essdee_yrp.dc_weight_excess.get_variant_secondary_uoms", return_value=rule),
			self.assertRaisesRegex(frappe.ValidationError, "second Delivery Challan"),
		):
			validate_dc_completion_row_secondary(dc_row, [{"uom": "Roll", "qty": 3}], item_variant="FABRIC-22")

		with (
			patch("essdee_yrp.dc_weight_excess.get_variant_secondary_uoms", return_value=rule),
			self.assertRaisesRegex(frappe.ValidationError, "greater than zero"),
		):
			validate_dc_completion_row_secondary(dc_row, [{"uom": "Roll", "qty": 0}], item_variant="FABRIC-22")

	def test_validate_secondary_multiple_managed_uoms_allows_any_one_positive(self):
		multi_rule = SecondaryUOMs(
			[
				{"uom": "Roll", "is_mandatory": 1, "is_default": 0},
				{"uom": "Bag", "is_mandatory": 1, "is_default": 0},
			]
		)
		dc_row = self._dc_row(delivered=10.0, rolls=2)
		with patch("essdee_yrp.dc_weight_excess.get_variant_secondary_uoms", return_value=multi_rule):
			# Only Roll > 0 (Bag = 0) passes.
			validate_dc_completion_row_secondary(
				dc_row,
				[{"uom": "Roll", "qty": 1}, {"uom": "Bag", "qty": 0}],
				item_variant="FABRIC-22",
			)
			# Only Bag > 0 (Roll = 0) passes.
			validate_dc_completion_row_secondary(
				dc_row,
				[{"uom": "Roll", "qty": 0}, {"uom": "Bag", "qty": 1}],
				item_variant="FABRIC-22",
			)
			# Both 0 fails with "Roll or Bag".
			with self.assertRaisesRegex(frappe.ValidationError, "Roll or Bag"):
				validate_dc_completion_row_secondary(
					dc_row,
					[{"uom": "Roll", "qty": 0}, {"uom": "Bag", "qty": 0}],
					item_variant="FABRIC-22",
				)

	def test_partial_grn_completion_updates_ste_received_qty_and_leaves_remaining_pending(self):
		grn_row = frappe._dict(name="GRNI-1", item_variant="FABRIC-22", quantity=10.0, ste_received_quantity=0.0)
		ste = self._completion_doc(
			rows=[
				frappe._dict(
					name="STED-G1",
					idx=1,
					item="FABRIC-22",
					qty=6.0,
					stock_qty=6.0,
					against="YRP Goods Received Note Item",
					against_id_detail="GRNI-1",
				)
			],
			purpose="GRN Completion",
			against="YRP Goods Received Note",
			against_id="GRN-1",
		)
		# Over-pending is rejected on GRN Completion.
		ste.items[0].qty = 11.0
		with (
			patch.object(frappe.db, "get_value", return_value=grn_row),
			self.assertRaisesRegex(frappe.ValidationError, "exceeds remaining pending"),
		):
			ste.validate_grn_completion_pending()

		# Partial 6 of 10 passes validation and updates ste_received_quantity to 6 with transfer_complete = 0.
		ste.items[0].qty = 6.0
		with patch.object(frappe.db, "get_value", return_value=grn_row):
			ste.validate_grn_completion_pending()

		grn_doc = frappe._dict(
			name="GRN-1",
			total_received_quantity=10.0,
			ste_transferred=0.0,
			items=[grn_row],
			sd_loose_piece_items=[],
		)
		with (
			patch.object(frappe, "get_doc", return_value=grn_doc),
			patch.object(frappe.db, "set_value") as set_value_mock,
		):
			ste.update_grn_completion(cancel=False)

		self.assertIn(
			("YRP Goods Received Note Item", "GRNI-1", "ste_received_quantity", 6.0),
			[call.args for call in set_value_mock.call_args_list],
		)
		grn_updates = [call for call in set_value_mock.call_args_list if call.args[0] == "YRP Goods Received Note"]
		self.assertEqual(len(grn_updates), 1)
		self.assertAlmostEqual(grn_updates[0].args[2]["ste_transferred"], 6.0)
		self.assertEqual(grn_updates[0].args[2]["transfer_complete"], 0)

		# Second partial transfer of remaining 4 completes the GRN (ste_transferred=10, transfer_complete=1).
		grn_doc.ste_transferred = 6.0
		ste.items[0].qty = 4.0
		with (
			patch.object(frappe, "get_doc", return_value=grn_doc),
			patch.object(frappe.db, "set_value") as set_value_mock2,
		):
			ste.update_grn_completion(cancel=False)

		grn_updates2 = [call for call in set_value_mock2.call_args_list if call.args[0] == "YRP Goods Received Note"]
		self.assertAlmostEqual(grn_updates2[0].args[2]["ste_transferred"], 10.0)
		self.assertEqual(grn_updates2[0].args[2]["transfer_complete"], 1)
