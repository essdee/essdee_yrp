from unittest.mock import patch

import frappe
from frappe.tests import UnitTestCase

from essdee_yrp import fabric_grn


def _stock_qty_by_output(plan):
	totals = {}
	for row in plan:
		output = row["goods_received_note_item"]
		totals[output] = totals.get(output, 0) + row["stock_qty"]
	return totals


PLAN = [
	{"item_variant": "40's GL Dyed Fabric New-Navy-19 Dia", "dimensions": {"lot": "F1"}, "stock_qty": 16.95}
]


class TestSupplierInputStockPrecision(UnitTestCase):
	def _validate(self, balance):
		with patch.object(fabric_grn, "_supplier_stock", return_value=(balance, 10)):
			fabric_grn.validate_supplier_input_stock(None, frappe._dict(), PLAN, {})

	def test_float_drift_in_the_balance_is_not_a_shortage(self):
		self._validate(16.949999)

	def test_real_shortage_is_reported(self):
		with self.assertRaisesRegex(frappe.ValidationError, "Need: 16.95, Stock: 16.9, Short: 0.05"):
			self._validate(16.9)


class TestSupplierInputStockProcessExcess(UnitTestCase):
	"""Identity Steaming: 2 outputs of one Navy variant, 100 kg delivered, 5% Process excess."""

	def _fixture(self, received=(52.0, 51.0)):
		work_order = frappe._dict(
			name="WO-STEAM-1",
			process_name="Steaming",
			deliverables=[
				frappe._dict(
					name="WO-IN-1",
					idx=1,
					item_variant="NAVY-FABRIC",
					uom="Kg",
					qty=100,
					pending_quantity=0,
					stock_update=0,
					is_calculated=1,
					valuation_rate=10,
				)
			],
		)
		grn = frappe._dict(from_warehouse="SUPPLIER-WH", posting_date="2026-12-04", posting_time="12:00:00")
		required = [
			{
				"goods_received_note_item": f"OUT-{index}",
				"received_item_variant": "NAVY-FABRIC",
				"item_variant": "NAVY-FABRIC",
				"qty": qty,
				"uom": "Kg",
			}
			for index, qty in enumerate(received, start=1)
		]
		return work_order, grn, required

	def _allocate(self, excess, balance=100.0, received=(52.0, 51.0)):
		work_order, grn, required = self._fixture(received)
		with (
			patch(
				"yrp.stock.utils.get_conversion_factor",
				return_value={"conversion_factor": 1, "stock_uom": "Kg"},
			),
			patch("yrp.stock.utils.get_stock_balance", return_value=(balance, 10)),
			patch(
				"yrp.yrp.doctype.yrp_work_order.yrp_work_order._stock_dimension_values",
				return_value={"lot": "LOT-1", "received_type": "Accepted"},
			),
			patch("essdee_yrp.fabric_reference.get_reference_allocations", return_value={}),
			patch("frappe.get_cached_value", return_value=excess),
		):
			return fabric_grn._allocate_to_work_order_deliverables(
				required, work_order, grn, allow_process_excess=True
			)

	def test_need_within_excess_consumes_only_the_supplier_stock(self):
		plan = self._allocate(excess=5)

		by_output = _stock_qty_by_output(plan)
		self.assertAlmostEqual(sum(by_output.values()), 100.0, places=6)
		self.assertTrue(all(row["stock_qty"] > 0 and row["quantity"] == row["stock_qty"] for row in plan))
		self.assertAlmostEqual(by_output["OUT-1"], 52 * 100 / 103, places=5)
		self.assertAlmostEqual(by_output["OUT-2"], 51 * 100 / 103, places=5)

	def test_need_over_excess_keeps_the_shortage_error(self):
		with self.assertRaisesRegex(frappe.ValidationError, "NAVY-FABRIC - Need: 106, Stock: 100, Short: 6"):
			self._allocate(excess=5, received=(55.0, 51.0))

	def test_excess_reads_the_process_default_excess(self):
		with patch("frappe.get_cached_value", return_value=15) as get_value:
			self.assertEqual(fabric_grn.get_process_excess_percentage(frappe._dict(process_name="Steaming")), 15)
		get_value.assert_called_once_with("YRP Process", "Steaming", "default_excess")

	def test_zero_excess_keeps_the_strict_check(self):
		with self.assertRaisesRegex(frappe.ValidationError, "NAVY-FABRIC - Need: 103, Stock: 100, Short: 3"):
			self._allocate(excess=0)

	def test_need_within_stock_is_consumed_in_full(self):
		plan = self._allocate(excess=5, balance=110.0)

		self.assertEqual(_stock_qty_by_output(plan), {"OUT-1": 52.0, "OUT-2": 51.0})

	def test_cancel_reverses_exactly_the_consumed_stock(self):
		from yrp.yrp.doctype.yrp_goods_received_note.yrp_goods_received_note import GoodsReceivedNote

		plan = self._allocate(excess=5)
		grn = frappe.new_doc("YRP Goods Received Note")
		self.assertTrue(issubclass(type(grn), GoodsReceivedNote))
		fabric_grn.populate_grn_deliverables(grn, plan)

		persisted = fabric_grn.load_submitted_consumption_plan(grn)

		self.assertAlmostEqual(sum(row["stock_qty"] for row in persisted), 100.0, places=6)
		self.assertEqual(
			[row["stock_qty"] for row in persisted], [round(row["stock_qty"], 6) for row in plan]
		)
