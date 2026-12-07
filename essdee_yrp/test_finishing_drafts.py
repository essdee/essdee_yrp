from unittest.mock import MagicMock, call, patch

import frappe
from frappe.tests import UnitTestCase

from essdee_yrp import fabric_grn
from essdee_yrp.finishing import drafts, packing_grn, transactions


class TestFinishingDrafts(UnitTestCase):
	def test_draft_is_committed_before_submit_and_submit_errors_propagate(self):
		doc = MagicMock()
		doc.submit.side_effect = frappe.ValidationError("short")
		order = MagicMock()
		order.attach_mock(doc.save, "save")
		with patch.object(drafts.frappe.db, "commit") as commit:
			order.attach_mock(commit, "commit")
			order.attach_mock(doc.submit, "submit")
			with self.assertRaisesRegex(frappe.ValidationError, "short"):
				drafts.save_draft_then_submit(doc)
		self.assertEqual(order.mock_calls, [call.save(), call.commit(), call.submit()])

	def test_create_dc_reuses_the_plan_draft_for_the_same_source_entry(self):
		draft = MagicMock()
		with (
			patch.object(transactions.drafts, "get_draft_delivery_challan", return_value=draft) as find,
			patch.object(transactions, "set_delivery_challan_values") as set_values,
			patch.object(transactions.drafts, "save_draft_then_submit", return_value="DC-9") as keep,
			patch.object(transactions.frappe, "new_doc") as new_doc,
		):
			name = transactions.create_delivery_challan(
				{}, "ITEM", "WO-1", "LOT-1", "S-1", "NA", "FP-1", "2026-12-07", source_entry="IE-1"
			)
		self.assertEqual(name, "DC-9")
		find.assert_called_once_with("WO-1", "LOT-1", "IE-1")
		self.assertIs(set_values.call_args.args[0], draft)
		keep.assert_called_once_with(draft)
		new_doc.assert_not_called()

	def test_draft_dc_lookup_matches_only_its_source_entry(self):
		rows = [
			frappe._dict(name="DC-2", finishing_source_entry="IE-1"),
			frappe._dict(name="DC-1", finishing_source_entry=None),
		]
		with (
			patch.object(drafts, "get_draft_delivery_challans", return_value=rows),
			patch.object(drafts.frappe, "get_doc", side_effect=lambda _doctype, name: name),
		):
			self.assertEqual(drafts.get_draft_delivery_challan("WO", "LOT"), "DC-1")
			self.assertEqual(drafts.get_draft_delivery_challan("WO", "LOT", "IE-1"), "DC-2")
			self.assertIsNone(drafts.get_draft_delivery_challan("WO", "LOT", "IE-2"))

	def test_dc_type_follows_the_draft_flags(self):
		self.assertEqual(drafts.get_delivery_challan_type(frappe._dict(loose_piece_dc=1)), "return_qty")
		self.assertEqual(drafts.get_delivery_challan_type(frappe._dict(pack_piece_dc=1)), "pack_return")
		self.assertEqual(drafts.get_delivery_challan_type(frappe._dict()), "balance")

	def test_grn_prefill_sums_sizes_and_restores_batches(self):
		grn = frappe._dict(
			name="GRN-1",
			delivery_location="S-1",
			actual_date="2026-12-05",
			items=[
				frappe._dict(item_variant="V-S", quantity=2),
				frappe._dict(item_variant="V-S", quantity=1),
				frappe._dict(item_variant="V-M", quantity=4),
			],
			packing_batches=[frappe._dict(colour="Red", box_quantity=3, ratio_json='{"S": 1, "M": 2}')],
		)
		plan = frappe._dict(work_order="WO", lot="LOT", production_detail="IPD")
		with (
			patch.object(drafts, "get_draft_grn", return_value=grn),
			patch.object(drafts.frappe.db, "get_value", return_value="Size"),
			patch.object(
				drafts, "get_variant_attr_details", side_effect=lambda variant: {"Size": variant[-1]}
			),
		):
			prefill = drafts.get_grn_prefill(plan)
		self.assertEqual(prefill["quantities"], {"S": 3, "M": 4})
		self.assertEqual(prefill["actual_date"], "2026-12-05")
		self.assertEqual(
			prefill["packing_batches"], [{"colour": "Red", "box_quantity": 3, "ratio": {"S": 1, "M": 2}}]
		)


class TestPackingGrnProblemsTogether(UnitTestCase):
	def test_piece_and_accessory_shortages_are_raised_in_one_error(self):
		def accessories(_grn, _work_order, _ipd, _garments, problems):
			problems.append("BUTTON - Need: 10, Stock: 0, Short: 10")
			return []

		with (
			patch.object(packing_grn, "is_dynamic_packing_grn", return_value=False),
			patch.object(packing_grn, "_allocate_consumed_garments", return_value=[]),
			patch.object(
				packing_grn,
				"get_loose_piece_shortages",
				return_value=["VEST-Loose Piece-M - Need: 5, Stock: 0, Short: 5"],
			),
			patch.object(packing_grn, "_allocate_consumed_accessories", side_effect=accessories),
			self.assertRaises(frappe.ValidationError) as raised,
		):
			packing_grn._calculate_packing_inputs(frappe._dict(), frappe._dict(), frappe._dict())
		message = str(raised.exception)
		self.assertIn("VEST-Loose Piece-M - Need: 5", message)
		self.assertIn("BUTTON - Need: 10", message)

	def test_allocation_collects_missing_inputs_and_shortages_when_given_a_list(self):
		problems = []
		with (
			patch.object(fabric_grn, "_work_order_input_sources", return_value=[]),
			patch.object(fabric_grn, "_matching_input_sources", return_value=[]),
			patch.object(fabric_grn, "get_supplier_input_shortages", return_value=["TAG short"]),
			patch("yrp.stock.utils.get_conversion_factor", return_value={"conversion_factor": 1}),
		):
			plan = fabric_grn._allocate_to_work_order_deliverables(
				[{"item_variant": "CARTON", "qty": 1, "uom": "Nos"}],
				frappe._dict(name="WO-1"),
				frappe._dict(flags=frappe._dict()),
				problems=problems,
			)
		self.assertEqual(plan, [])
		self.assertEqual(len(problems), 2)
		self.assertIn("CARTON", problems[0])
		self.assertEqual(problems[1], "TAG short")
