from unittest.mock import patch

import frappe
from frappe.tests import UnitTestCase

from essdee_yrp.garment_grn import (
	_validated_grn_demands,
	calculate_stitching_consumption_plan,
	get_stitching_delivered_quantity,
	validate_stitching_receivable_allowance,
)

COMBINATION = '{"major_colour":"Black"}'


def _deliverable(name, item_variant, qty, pending_quantity):
	return frappe._dict(
		name=name,
		idx=1,
		item_variant=item_variant,
		uom="Nos",
		qty=qty,
		pending_quantity=pending_quantity,
		stock_update=0,
		is_calculated=1,
		set_combination=COMBINATION,
	)


def _work_order(pending_quantity=62):
	receivable = frappe._dict(
		name="WO-OUT-60",
		item_variant="TSHIRT-Black-60",
		uom="Nos",
		qty=62,
		pending_quantity=pending_quantity,
		table_index=0,
		row_index="matrix-0000",
		set_combination=COMBINATION,
	)
	return frappe._dict(
		name="WO-STITCH-1",
		production_detail="IPD-1",
		lot="LOT-1",
		process_name="Stitching",
		receivables=[receivable],
		deliverables=[
			_deliverable("WO-IN-FRONT", "TSHIRT-Front-Black-60", 62, -38),
			_deliverable("WO-IN-SLEEVE", "TSHIRT-Sleeve-Black-60", 124, -76),
			_deliverable("WO-IN-LABEL", "LABEL-60", 62, 62),
		],
	)


def _required_inputs(_ipd, _lot, _process_name, demands):
	quantity = demands[0]["qty"]
	inputs = [
		{
			"item_variant": "TSHIRT-Front-Black-60",
			"qty": quantity,
			"uom": "Nos",
			"set_combination": COMBINATION,
		},
		{
			"item_variant": "TSHIRT-Sleeve-Black-60",
			"qty": quantity * 2,
			"uom": "Nos",
			"set_combination": COMBINATION,
		},
		{"item_variant": "LABEL-60", "qty": quantity, "uom": "Nos", "set_combination": COMBINATION},
	]
	return inputs, [{"item_variant": "TSHIRT-Black-60", "qty": quantity}]


def _received(quantity, received_type="Accepted"):
	return frappe._dict(
		name=f"GRN-ROW-{received_type}",
		idx=1,
		quantity=quantity,
		item_variant="TSHIRT-Black-60",
		uom="Nos",
		ref_doctype="YRP Work Order Receivables",
		ref_docname="WO-OUT-60",
		set_combination=COMBINATION,
		received_type=received_type,
	)


class TestStitchingGrnDeliveredAllowance(UnitTestCase):
	def setUp(self):
		ipd = frappe._dict(name="IPD-1", item="TSHIRT")
		lot = frappe._dict(name="LOT-1")
		self.patches = [
			patch(
				"essdee_yrp.garment_grn.frappe.get_cached_doc",
				side_effect=lambda doctype, _name: ipd if doctype == "YRP Item Production Detail" else lot,
			),
			patch(
				"essdee_yrp.garment_work_order.calculate_garment_process_rows",
				side_effect=_required_inputs,
			),
			patch(
				"essdee_yrp.garment_grn.get_parent_item",
				side_effect=lambda variant: "LABEL" if variant.startswith("LABEL") else "TSHIRT",
			),
			patch("yrp.utils.get_variant_attr_details", return_value={"Size": "60 cm"}),
			patch("essdee_yrp.fabric_reference.get_reference_allocations", return_value={}),
			patch(
				"yrp.stock.utils.get_conversion_factor",
				return_value={"conversion_factor": 1, "stock_uom": "Nos"},
			),
			patch(
				"yrp.yrp.doctype.yrp_work_order.yrp_work_order._stock_dimension_values",
				return_value={},
			),
			patch(
				"yrp.yrp.doctype.yrp_goods_received_note.yrp_goods_received_note._wo_excess_percentage",
				return_value=0,
			),
		]
		for patcher in self.patches:
			patcher.start()
			self.addCleanup(patcher.stop)

	def test_delivered_quantity_comes_from_delivered_panels_not_order(self):
		work_order = _work_order()

		self.assertEqual(get_stitching_delivered_quantity(work_order, work_order.receivables[0]), 100)

	def test_receipt_up_to_delivered_panels_is_allowed_beyond_ordered_qty(self):
		grn = frappe._dict(items=[_received(99), _received(1, "Adas")])

		allowances = validate_stitching_receivable_allowance(grn, _work_order())

		self.assertEqual(allowances, {"WO-OUT-60": 100})

	def test_receipt_beyond_delivered_panels_is_rejected(self):
		grn = frappe._dict(items=[_received(100), _received(1, "Adas")])

		with self.assertRaisesRegex(frappe.ValidationError, "delivered 100"):
			validate_stitching_receivable_allowance(grn, _work_order())

	def test_earlier_receipts_reduce_the_delivered_allowance(self):
		grn = frappe._dict(items=[_received(61)])

		with self.assertRaisesRegex(frappe.ValidationError, "only 60"):
			validate_stitching_receivable_allowance(grn, _work_order(pending_quantity=22))

	def test_submit_gate_uses_delivered_allowance_for_stitching(self):
		from essdee_yrp.overrides.goods_received_note import EssdeeGoodsReceivedNote

		grn = frappe.get_doc(
			{
				"doctype": "YRP Goods Received Note",
				"against": "YRP Work Order",
				"against_id": "WO-STITCH-1",
				"items": [_received(100)],
			}
		)
		self.assertIsInstance(grn, EssdeeGoodsReceivedNote)
		with (
			patch("essdee_yrp.garment_grn._is_stitching_garment_grn", return_value=True),
			patch("essdee_yrp.overrides.goods_received_note.frappe.get_doc", return_value=_work_order()),
			patch.object(EssdeeGoodsReceivedNote, "validate_against_correction_pending") as correction,
		):
			grn.validate_against_work_order_pending()

		self.assertEqual(grn.items[0].max_receivable_quantity, 100)
		self.assertEqual(grn.items[0].pending_quantity, 62)
		correction.assert_called_once()

	def test_calculate_plans_receipt_above_ordered_and_delivered_without_refusal(self):
		work_order = _work_order()
		grn = frappe._dict(
			against_id="WO-STITCH-1",
			items=[_received(150)],
			flags=frappe._dict(skip_input_stock_check=True),
		)
		with (
			patch("essdee_yrp.garment_grn._is_stitching_garment_grn", return_value=True),
			patch("essdee_yrp.garment_grn.frappe.get_doc", return_value=work_order),
			patch("essdee_yrp.fabric_grn.get_stock_balance", return_value=0, create=True),
			patch(
				"essdee_yrp.fabric_grn._input_plan_row",
				side_effect=lambda required, source, qty, *_: (required["item_variant"], qty),
			),
		):
			plan = calculate_stitching_consumption_plan(grn)

		totals = {}
		for variant, quantity in plan:
			totals[variant] = totals.get(variant, 0) + quantity
		self.assertEqual(totals["TSHIRT-Front-Black-60"], 150)
		self.assertEqual(totals["TSHIRT-Sleeve-Black-60"], 300)

	def test_calculate_demands_accept_quantity_above_work_order_calculation(self):
		work_order = frappe._dict(
			work_order_calculated_items=[
				frappe._dict(
					name="CALC-1", item_variant="TSHIRT-Black-60", quantity=62, table_index=0, row_index=0
				)
			]
		)

		demands = _validated_grn_demands(
			work_order, frappe._dict(name="IPD-1", item="TSHIRT"), [{"source_row": "CALC-1", "qty": 150}]
		)

		self.assertEqual(demands[0]["qty"], 150)
