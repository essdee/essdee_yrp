from contextlib import ExitStack
from unittest.mock import MagicMock, patch

import frappe
from frappe.tests import UnitTestCase

from essdee_yrp.work_order_close import (
	_get_excess_output_allocations,
	_get_owned_output_sle,
	_validate_internal_transfers_complete,
	close_work_order,
	get_work_order_output_allocations,
	post_close_valuation,
)


class TestWorkOrderClose(UnitTestCase):
	def setUp(self):
		# flt(..., precision) reads the rounding method; load it before tests mock frappe.db.sql.
		frappe.get_system_settings("rounding_method")
		precision = patch("essdee_yrp.work_order_close.get_stock_qty_precision", return_value=3)
		precision.start()
		self.addCleanup(precision.stop)

	def _manager_close_doc(self):
		row = frappe._dict(
			name="WOD-1",
			idx=1,
			item_variant="INPUT-VARIANT",
			uom="Piece",
			qty=5000,
			pending_quantity=-500,
			stock_update=5200,
			valuation_rate=0,
			rate=0,
		)
		doc = frappe._dict(
			name="WO-1",
			doctype="YRP Work Order",
			docstatus=1,
			open_status="Open",
			supplier="SUPPLIER-1",
			deliverables=[row],
			sd_close_reason=None,
		)
		doc.save = MagicMock()
		doc.check_permission = MagicMock()
		return doc, row

	def test_selected_reason_is_stored_only_in_essdee_fields(self):
		doc = frappe._dict(
			name="WO-1",
			docstatus=1,
			open_status="Open",
			sd_close_reason=None,
		)
		doc.save = MagicMock()
		doc.check_permission = MagicMock()
		with (
			patch.object(frappe.db, "sql"),
			patch.object(frappe, "get_doc", return_value=doc),
			patch("essdee_yrp.work_order_close._is_wo_close_manager", return_value=False),
			patch("essdee_yrp.work_order_close._apply_close_details") as apply_details,
			patch.object(frappe, "msgprint"),
		):
			result = close_work_order(
				"WO-1",
				sd_close_reason="Others",
				close_other_reason="Production stopped",
				close_remarks="Reviewed",
			)

		apply_details.assert_called_once_with(
			doc,
			"Close Request",
			None,
			"Production stopped",
			"Reviewed",
		)
		self.assertEqual(doc.sd_close_reason, "Others")
		doc.save.assert_called_once_with(ignore_permissions=True)
		self.assertEqual(result, {"status": "Close Request", "deducted_qty": 0.0})

	def test_base_desk_close_reason_argument_is_an_input_alias(self):
		doc = frappe._dict(
			name="WO-1",
			docstatus=1,
			open_status="Open",
			sd_close_reason=None,
		)
		doc.save = MagicMock()
		doc.check_permission = MagicMock()
		with (
			patch.object(frappe.db, "sql"),
			patch.object(frappe, "get_doc", return_value=doc),
			patch("essdee_yrp.work_order_close._is_wo_close_manager", return_value=False),
			patch("essdee_yrp.work_order_close._apply_close_details"),
			patch.object(frappe, "msgprint"),
		):
			close_work_order("WO-1", close_reason="Sewing Shortage")

		self.assertEqual(doc.sd_close_reason, "Sewing Shortage")

	def _request_doc(self, is_internal_unit=0):
		doc = frappe._dict(
			name="WO-1", docstatus=1, open_status="Open", sd_close_reason=None,
			is_internal_unit=is_internal_unit, supplier="SUPPLIER-1",
		)
		doc.save = MagicMock()
		doc.check_permission = MagicMock()
		return doc

	def test_bulk_close_closes_every_order_directly_without_approver_role(self):
		for internal in (0, 1):
			with self.subTest(internal=internal):
				doc = self._request_doc(is_internal_unit=internal)
				frappe.flags.work_order_bulk_close = True
				self.addCleanup(setattr, frappe.flags, "work_order_bulk_close", None)
				with (
					patch.object(frappe.db, "sql"),
					patch.object(frappe, "get_doc", return_value=doc),
					patch("essdee_yrp.work_order_close._is_wo_close_manager", return_value=False) as manager,
					patch(
						"essdee_yrp.work_order_close._validate_wo_close",
						side_effect=frappe.ValidationError("No GRN"),
					),
				):
					with self.assertRaisesRegex(frappe.ValidationError, "No GRN"):
						close_work_order("WO-1", sd_close_reason="NA")
				manager.assert_not_called()
				doc.save.assert_not_called()

	def test_single_close_without_approver_role_creates_a_close_request(self):
		for internal in (0, 1):
			with self.subTest(internal=internal):
				doc = self._request_doc(is_internal_unit=internal)
				frappe.flags.work_order_bulk_close = None
				with (
					patch.object(frappe.db, "sql"),
					patch.object(frappe, "get_doc", return_value=doc),
					patch("essdee_yrp.work_order_close._is_wo_close_manager", return_value=False),
					patch.object(frappe, "msgprint") as message,
				):
					result = close_work_order("WO-1", sd_close_reason="NA")
				self.assertEqual(result["status"], "Close Request")
				self.assertTrue(message.called)

	def test_close_requires_internal_transfers_to_be_complete(self):
		for doctype, label in (("YRP Delivery Challan", "Delivery Challan DC-1"), ("YRP Goods Received Note", "GRN DC-1")):
			with self.subTest(doctype=doctype):
				def get_all(name, filters=None, **kwargs):
					return ["DC-1"] if name == doctype and filters.get("transfer_complete") == 0 else []

				with patch.object(frappe, "get_all", side_effect=get_all):
					with self.assertRaisesRegex(frappe.ValidationError, label):
						_validate_internal_transfers_complete("WO-1")

	def test_invalid_fixed_reason_is_rejected(self):
		with self.assertRaises(frappe.ValidationError):
			close_work_order("WO-1", sd_close_reason="Arbitrary free text")

	def test_close_requires_authoritative_work_order_write_permission(self):
		doc = frappe._dict(name="WO-1", docstatus=1, open_status="Open")
		doc.check_permission = MagicMock(side_effect=frappe.PermissionError("Not permitted"))
		with (
			patch.object(frappe.db, "sql"),
			patch.object(frappe, "get_doc", return_value=doc),
			patch("essdee_yrp.work_order_close._is_wo_close_manager") as manager,
		):
			with self.assertRaises(frappe.PermissionError):
				close_work_order("WO-1", sd_close_reason="NA")

		manager.assert_not_called()

	@patch("essdee_yrp.work_order_close.has_close_valuation", return_value=False)
	def test_manager_close_reduces_unreturned_excess_at_actual_fifo_value(self, _has_close_valuation):
		doc, row = self._manager_close_doc()
		ledger_result = {
			"entries": {
				"wo-close:WOD-1": {
					"sle": "SLE-EXCESS-IN",
					"rate": 13,
					"value": 3900,
				}
			}
		}

		def record_usage(_doc, plan):
			plan["audit_row"] = frappe._dict(name="WO-EXCESS-1")

		with (
			patch.object(frappe.db, "sql") as sql,
			patch.object(frappe, "get_doc", return_value=doc),
			patch.object(
				frappe.db,
				"get_value",
				return_value=frappe._dict(item="OUTPUT-VARIANT", qty=400, rate=20),
			),
			patch("essdee_yrp.work_order_close._is_wo_close_manager", return_value=True),
			patch("essdee_yrp.work_order_close._validate_wo_close"),
			patch("essdee_yrp.work_order_close._validate_internal_transfers_complete"),
			patch("essdee_yrp.work_order_close._apply_close_details"),
			patch("essdee_yrp.work_order_close._has_mapped_output_lineage", return_value=True),
			patch(
				"essdee_yrp.work_order_close._stock_dimension_values",
				return_value={"lot": "LOT-1", "received_type": "Accepted"},
			),
			patch(
				"essdee_yrp.work_order_close._get_excess_output_allocations",
				return_value=[
					{
						"output_receipt_sle": "SLE-OUTPUT-1",
						"output_voucher": "GRN-1",
						"output_detail": "GRN-ITEM-1",
						"output_item": "OUTPUT-VARIANT",
						"allocation_weight": 2,
					}
				],
			),
			patch(
				"essdee_yrp.work_order_close._record_excess_usage",
				side_effect=record_usage,
			),
			patch(
				"yrp.yrp.doctype.yrp_delivery_challan.yrp_delivery_challan._get_warehouse_for_supplier",
				return_value="WH-1",
			),
			patch(
				"yrp.stock.utils.get_conversion_factor",
				return_value={"conversion_factor": 1, "stock_uom": "Piece"},
			),
			patch("yrp.stock.utils.get_stock_balance", return_value=(300, 12)),
			patch(
				"yrp.stock.stock_ledger.make_sl_entries",
				return_value=ledger_result,
			) as make_entries,
			patch("yrp.stock.stock_ledger.enqueue_voucher_repost") as enqueue_repost,
			patch("yrp.stock.utils.close_voucher_reservations") as close_reservations,
			patch(
				"yrp.yrp_stock.doctype.yrp_stock_valuation_adjustment.yrp_stock_valuation_adjustment.register_production_links"
			) as register_links,
			patch(
				"yrp.yrp_stock.doctype.yrp_stock_valuation_adjustment.yrp_stock_valuation_adjustment.create_adjustment"
			) as create_adjustment,
			patch("essdee_yrp.work_order_close.nowdate", return_value="2026-08-26"),
			patch("essdee_yrp.work_order_close.nowtime", return_value="17:30:00"),
		):
			result = close_work_order("WO-1", sd_close_reason="Sewing Shortage")

		self.assertIn("FOR UPDATE", sql.call_args.args[0])
		posted = make_entries.call_args.args[0]
		self.assertEqual(len(posted), 1)
		self.assertEqual(posted[0]["qty"], -300)
		self.assertEqual(posted[0]["outgoing_rate"], 12)
		self.assertTrue(make_entries.call_args.kwargs["return_details"])
		self.assertTrue(make_entries.call_args.kwargs["force_inline"])
		self.assertEqual(row.stock_update, 5500)
		self.assertEqual(result, {"status": "Close", "deducted_qty": 300.0})
		doc.save.assert_called_once_with(ignore_permissions=True)
		close_reservations.assert_called_once_with("YRP Work Order", "WO-1")
		enqueue_repost.assert_called_once()
		self.assertEqual(
			register_links.call_args.args[2][0]["consumption_sle"],
			"SLE-EXCESS-IN",
		)
		allocation = create_adjustment.call_args.kwargs["allocations"][0]
		self.assertEqual(allocation["target_sle"], "SLE-OUTPUT-1")
		self.assertEqual(allocation["difference"], 3900)
		self.assertEqual(allocation["new_rate"], 29.75)

	def test_manager_close_fails_instead_of_clipping_unavailable_excess(self):
		doc, _row = self._manager_close_doc()
		with (
			patch.object(frappe.db, "sql"),
			patch.object(frappe, "get_doc", return_value=doc),
			patch("essdee_yrp.work_order_close._is_wo_close_manager", return_value=True),
			patch("essdee_yrp.work_order_close._validate_wo_close"),
			patch("essdee_yrp.work_order_close._validate_internal_transfers_complete"),
			patch(
				"essdee_yrp.work_order_close._stock_dimension_values",
				return_value={"lot": "LOT-1", "received_type": "Accepted"},
			),
			patch(
				"yrp.yrp.doctype.yrp_delivery_challan.yrp_delivery_challan._get_warehouse_for_supplier",
				return_value="WH-1",
			),
			patch(
				"yrp.stock.utils.get_conversion_factor",
				return_value={"conversion_factor": 1, "stock_uom": "Piece"},
			),
			patch("yrp.stock.utils.get_stock_balance", return_value=(1, 12)),
			patch("yrp.stock.stock_ledger.make_sl_entries") as make_entries,
			patch("essdee_yrp.work_order_close.nowdate", return_value="2026-08-26"),
			patch("essdee_yrp.work_order_close.nowtime", return_value="17:30:00"),
		):
			with self.assertRaises(frappe.ValidationError):
				close_work_order("WO-1", sd_close_reason="Sewing Shortage")

		make_entries.assert_not_called()
		doc.save.assert_not_called()

	def test_unconsumed_accessory_is_allocated_to_every_received_output(self):
		work_order = frappe._dict(name="WO-1")
		deliverable = frappe._dict(name="WOD-FOLDING-CLOTH", idx=25)
		dimensions = {"lot": "LOT-1", "received_type": "Accepted"}
		outputs = [
			frappe._dict(
				output_receipt_sle=f"SLE-{size}",
				output_voucher="GRN-1",
				output_detail=f"GRN-ITEM-{size}",
				output_item=f"GARMENT-{size}",
				allocation_weight=qty,
			)
			for size, qty in (("M", 4), ("L", 5))
		]
		with patch.object(frappe.db, "sql", side_effect=[[], outputs]) as sql:
			allocations = _get_excess_output_allocations(work_order, deliverable, dimensions)

		self.assertIn("sle.qty AS allocation_weight", sql.call_args.args[0])
		self.assertEqual(sql.call_args.args[1], ("WO-1",))
		self.assertEqual(
			[(row["output_receipt_sle"], row["allocation_weight"]) for row in allocations],
			[("SLE-M", 4), ("SLE-L", 5)],
		)
		self.assertEqual(allocations[1]["output_item"], "GARMENT-L")

	def test_linked_row_allocates_to_the_matching_grn_output(self):
		work_order = frappe._dict(name="WO-1")
		deliverable = frappe._dict(name="WOD-1", idx=4)
		dimensions = {"lot": "LOT-1", "received_type": "Accepted"}
		rows = [
			frappe._dict(
				output_receipt_sle="SLE-1",
				output_voucher="GRN-1",
				output_detail="GRN-ITEM-1",
				output_item="OUT-1",
				stock_qty=qty,
				stock_dimensions='{"lot": "LOT-1", "received_type": "Accepted"}',
			)
			for qty in (3, 2)
		]
		with patch.object(frappe.db, "sql", return_value=rows):
			allocations = _get_excess_output_allocations(work_order, deliverable, dimensions)

		self.assertEqual(
			allocations,
			[
				{
					"output_receipt_sle": "SLE-1",
					"output_voucher": "GRN-1",
					"output_item": "OUT-1",
					"allocation_weight": 5,
				}
			],
		)

	def test_grn_rows_merged_into_one_receipt_sle_share_one_allocation(self):
		work_order = frappe._dict(name="WO-1")
		deliverable = frappe._dict(name="WOD-1", idx=4)
		dimensions = {"lot": "LOT-1", "received_type": "Accepted"}
		rows = [
			frappe._dict(
				output_receipt_sle="SLE-MERGED",
				output_voucher="GRN-1",
				output_detail=detail,
				output_item="FABRIC",
				stock_qty=qty,
				stock_dimensions='{"lot": "LOT-1", "received_type": "Accepted"}',
			)
			for detail, qty in (("GRN-ITEM-1", 110.9), ("GRN-ITEM-2", 263))
		]
		with patch.object(frappe.db, "sql", return_value=rows):
			allocations = _get_excess_output_allocations(work_order, deliverable, dimensions)

		self.assertEqual(
			allocations,
			[
				{
					"output_receipt_sle": "SLE-MERGED",
					"output_voucher": "GRN-1",
					"output_item": "FABRIC",
					"allocation_weight": 373.9,
				}
			],
		)

	def test_work_order_output_allocations_count_a_merged_receipt_sle_once(self):
		with patch.object(frappe.db, "sql", return_value=[]) as sql:
			get_work_order_output_allocations(frappe._dict(name="WO-1"))

		query = sql.call_args.args[0]
		self.assertIn("SELECT DISTINCT d.output_receipt_sle", query)
		self.assertNotIn("goods_received_note_item", query)

	def test_close_valuation_spreads_write_off_over_merged_receipt_once(self):
		plan = {
			"deliverable": frappe._dict(item_variant="YARN"),
			"ledger_detail": {"sle": "SLE-WRITE-OFF", "value": 747.8},
			"stock_quantity": 7.2,
			"audit_row": frappe._dict(name="AUDIT-1"),
			"dimensions": {"lot": "LOT-1"},
			"output_allocations": [
				{
					"output_receipt_sle": "SLE-MERGED",
					"output_voucher": "GRN-1",
					"output_item": "FABRIC",
					"allocation_weight": 373.9,
				}
			],
		}
		receipt = frappe._dict(item="FABRIC", qty=373.9, rate=100)
		adjustment = "yrp.yrp_stock.doctype.yrp_stock_valuation_adjustment.yrp_stock_valuation_adjustment"
		with (
			patch.object(frappe.db, "get_value", return_value=receipt) as get_value,
			patch(f"{adjustment}.register_production_links"),
			patch(f"{adjustment}.create_adjustment") as create_adjustment,
		):
			post_close_valuation(frappe._dict(doctype="YRP Work Order", name="WO-1"), [plan], "2026-11-28")

		self.assertNotIn("voucher_detail_no", get_value.call_args.args[1])
		allocations = create_adjustment.call_args.kwargs["allocations"]
		self.assertEqual(len(allocations), 1)
		self.assertEqual(allocations[0]["target_sle"], "SLE-MERGED")
		self.assertAlmostEqual(allocations[0]["quantity"], 7.2)
		self.assertAlmostEqual(allocations[0]["new_rate"], 102)

	def test_lineage_in_other_stock_dimensions_names_the_mismatch(self):
		work_order = frappe._dict(name="WO-1")
		deliverable = frappe._dict(
			name="WOD-1",
			idx=4,
			item_variant="FABRIC-NAVY",
			qty=20,
			pending_quantity=5,
			stock_update=3,
			uom="Kg",
		)
		dimensions = {"lot": "LOT-1", "received_type": "Accepted"}
		mismatched = frappe._dict(
			output_receipt_sle="SLE-1",
			output_voucher="GRN-1",
			output_detail="GRN-ITEM-1",
			output_item="OUT-1",
			stock_qty=5,
			stock_dimensions='{"lot": "LOT-2", "received_type": "Accepted"}',
		)
		with (
			patch.object(frappe.db, "sql", return_value=[mismatched]),
			self.assertRaises(frappe.ValidationError) as raised,
		):
			_get_excess_output_allocations(work_order, deliverable, dimensions)

		message = str(raised.exception)
		for text in ("WO-1", "row 4", "FABRIC-NAVY", "12 Kg", "GRN-1", "lot LOT-2", "LOT-1"):
			self.assertIn(text, message)
		self.assertIn("then close again", message)

	def test_close_writes_off_leftover_of_work_order_without_lineage(self):
		doc, row = self._manager_close_doc()
		doc.add_comment = MagicMock()
		ledger_result = {"entries": {"wo-close:WOD-1": {"sle": "SLE-WRITE-OFF", "rate": 12, "value": 2400}}}

		def record_usage(_doc, plan):
			plan["audit_row"] = frappe._dict(name="WO-EXCESS-1")

		with ExitStack() as stack:
			for target, kwargs in (
				("essdee_yrp.work_order_close._is_wo_close_manager", {"return_value": True}),
				("essdee_yrp.work_order_close._validate_wo_close", {}),
				("essdee_yrp.work_order_close._validate_internal_transfers_complete", {}),
				("essdee_yrp.work_order_close._apply_close_details", {}),
				("essdee_yrp.work_order_close._has_mapped_output_lineage", {"return_value": False}),
				("essdee_yrp.work_order_close.has_close_valuation", {"return_value": False}),
				(
					"essdee_yrp.work_order_close._stock_dimension_values",
					{"return_value": {"lot": "LOT-1", "received_type": "Accepted"}},
				),
				("essdee_yrp.work_order_close._record_excess_usage", {"side_effect": record_usage}),
				(
					"yrp.yrp.doctype.yrp_delivery_challan.yrp_delivery_challan._get_warehouse_for_supplier",
					{"return_value": "WH-1"},
				),
				(
					"yrp.stock.utils.get_conversion_factor",
					{"return_value": {"conversion_factor": 1, "stock_uom": "Piece"}},
				),
				("yrp.stock.utils.get_stock_balance", {"return_value": (200, 12)}),
				("yrp.stock.stock_ledger.enqueue_voucher_repost", {}),
				("yrp.stock.utils.close_voucher_reservations", {}),
				("essdee_yrp.work_order_close.nowdate", {"return_value": "2026-08-26"}),
				("essdee_yrp.work_order_close.nowtime", {"return_value": "17:30:00"}),
			):
				stack.enter_context(patch(target, **kwargs))
			stack.enter_context(patch.object(frappe.db, "sql"))
			stack.enter_context(patch.object(frappe, "get_doc", return_value=doc))
			allocations = stack.enter_context(
				patch("essdee_yrp.work_order_close._get_excess_output_allocations")
			)
			make_entries = stack.enter_context(
				patch("yrp.stock.stock_ledger.make_sl_entries", return_value=ledger_result)
			)
			svc = "yrp.yrp_stock.doctype.yrp_stock_valuation_adjustment.yrp_stock_valuation_adjustment"
			register_links = stack.enter_context(patch(f"{svc}.register_production_links"))
			create_adjustment = stack.enter_context(patch(f"{svc}.create_adjustment"))
			result = close_work_order("WO-1", sd_close_reason="Sewing Shortage")

		allocations.assert_not_called()
		self.assertEqual(make_entries.call_args.args[0][0]["qty"], -200)
		self.assertEqual(row.stock_update, 5400)
		self.assertEqual(result, {"status": "Close", "deducted_qty": 200.0})
		self.assertEqual(register_links.call_args.args[2], [])
		self.assertEqual(create_adjustment.call_args.kwargs["allocations"], [])
		comment = doc.add_comment.call_args.args
		self.assertEqual(comment[0], "Comment")
		self.assertIn("without cost allocation (migrated GRNs without lineage)", comment[1])
		self.assertIn("INPUT-VARIANT", comment[1])

	def test_close_carries_unconsumed_accessory_value_into_every_received_output(self):
		doc, row = self._manager_close_doc()
		ledger_result = {"entries": {"wo-close:WOD-1": {"sle": "SLE-UNSEWN", "rate": 13, "value": 3900}}}

		def record_usage(_doc, plan):
			plan["audit_row"] = frappe._dict(name="WO-EXCESS-1")

		with ExitStack() as stack:
			for target, kwargs in (
				("essdee_yrp.work_order_close._is_wo_close_manager", {"return_value": True}),
				("essdee_yrp.work_order_close._validate_wo_close", {}),
				("essdee_yrp.work_order_close._validate_internal_transfers_complete", {}),
				("essdee_yrp.work_order_close._apply_close_details", {}),
				("essdee_yrp.work_order_close.has_close_valuation", {"return_value": False}),
				(
					"essdee_yrp.work_order_close._stock_dimension_values",
					{"return_value": {"lot": "LOT-1", "received_type": "Accepted"}},
				),
				("essdee_yrp.work_order_close._record_excess_usage", {"side_effect": record_usage}),
				(
					"yrp.yrp.doctype.yrp_delivery_challan.yrp_delivery_challan._get_warehouse_for_supplier",
					{"return_value": "WH-1"},
				),
				(
					"yrp.stock.utils.get_conversion_factor",
					{"return_value": {"conversion_factor": 1, "stock_uom": "Piece"}},
				),
				("yrp.stock.utils.get_stock_balance", {"return_value": (300, 12)}),
				("yrp.stock.stock_ledger.enqueue_voucher_repost", {}),
				("yrp.stock.utils.close_voucher_reservations", {}),
				("essdee_yrp.work_order_close.nowdate", {"return_value": "2026-08-26"}),
				("essdee_yrp.work_order_close.nowtime", {"return_value": "17:30:00"}),
			):
				stack.enter_context(patch(target, **kwargs))
			stack.enter_context(patch.object(frappe.db, "sql", side_effect=_unconsumed_accessory_sql))
			stack.enter_context(patch.object(frappe.db, "get_value", side_effect=_output_receipt))
			stack.enter_context(patch.object(frappe, "get_doc", return_value=doc))
			make_entries = stack.enter_context(
				patch("yrp.stock.stock_ledger.make_sl_entries", return_value=ledger_result)
			)
			svc = "yrp.yrp_stock.doctype.yrp_stock_valuation_adjustment.yrp_stock_valuation_adjustment"
			register_links = stack.enter_context(patch(f"{svc}.register_production_links"))
			create_adjustment = stack.enter_context(patch(f"{svc}.create_adjustment"))
			result = close_work_order("WO-1", sd_close_reason="Sewing Shortage")

		self.assertEqual(make_entries.call_args.args[0][0]["qty"], -300)
		self.assertEqual(row.stock_update, 5500)
		self.assertEqual(result, {"status": "Close", "deducted_qty": 300.0})
		links = register_links.call_args.args[2]
		self.assertEqual([link["output_receipt_sle"] for link in links], ["SLE-M", "SLE-L"])
		self.assertEqual([link["consumption_sle"] for link in links], ["SLE-UNSEWN"] * 2)
		allocations = create_adjustment.call_args.kwargs["allocations"]
		self.assertEqual([round(row["difference"], 2) for row in allocations], [1733.33, 2166.67])
		self.assertAlmostEqual(sum(row["difference"] for row in allocations), 3900)
		self.assertEqual([round(row["quantity"], 2) for row in allocations], [133.33, 166.67])

	def test_close_leaves_pieces_the_packing_unit_holds_as_another_stage(self):
		doc, row = self._manager_close_doc()
		with (
			patch.object(frappe.db, "sql"),
			patch.object(frappe, "get_doc", return_value=doc),
			patch("essdee_yrp.work_order_close._is_wo_close_manager", return_value=True),
			patch("essdee_yrp.work_order_close._validate_wo_close"),
			patch("essdee_yrp.work_order_close._validate_internal_transfers_complete"),
			patch("essdee_yrp.work_order_close._apply_close_details"),
			patch(
				"essdee_yrp.work_order_close.get_job_worker_stock_variant",
				return_value="INPUT-VARIANT-LOOSE-PIECE",
			),
			patch(
				"yrp.yrp.doctype.yrp_delivery_challan.yrp_delivery_challan._get_warehouse_for_supplier",
				return_value="WH-1",
			),
			patch("yrp.stock.utils.get_stock_balance") as get_balance,
			patch("yrp.stock.stock_ledger.make_sl_entries", return_value={"entries": {}}) as make_entries,
			patch("essdee_yrp.work_order_close.nowdate", return_value="2026-08-26"),
			patch("essdee_yrp.work_order_close.nowtime", return_value="17:30:00"),
			patch("yrp.stock.stock_ledger.enqueue_voucher_repost"),
			patch("yrp.stock.utils.close_voucher_reservations"),
			patch(
				"yrp.yrp_stock.doctype.yrp_stock_valuation_adjustment.yrp_stock_valuation_adjustment.register_production_links"
			),
			patch(
				"yrp.yrp_stock.doctype.yrp_stock_valuation_adjustment.yrp_stock_valuation_adjustment.create_adjustment"
			),
		):
			result = close_work_order("WO-1", sd_close_reason="Sewing Shortage")

		get_balance.assert_not_called()
		self.assertEqual(make_entries.call_args.args[0], [])
		self.assertEqual(row.stock_update, 5200)
		self.assertEqual(result, {"status": "Close", "deducted_qty": 0})

	def test_close_skips_float_residual_and_keeps_real_leftover(self):
		doc, residual = self._manager_close_doc()
		residual.update(qty=1.33, pending_quantity=0.13, stock_update=1.2)
		leftover = frappe._dict(residual, name="WOD-2", idx=2, qty=1.0, pending_quantity=0, stock_update=0.9)
		doc.deliverables = [residual, leftover]
		with (
			patch.object(frappe.db, "sql"),
			patch.object(frappe, "get_doc", return_value=doc),
			patch("essdee_yrp.work_order_close._is_wo_close_manager", return_value=True),
			patch("essdee_yrp.work_order_close._validate_wo_close"),
			patch("essdee_yrp.work_order_close._validate_internal_transfers_complete"),
			patch("essdee_yrp.work_order_close._apply_close_details"),
			patch("essdee_yrp.work_order_close._has_mapped_output_lineage", return_value=True),
			patch("essdee_yrp.work_order_close._get_excess_output_allocations", return_value=[]),
			patch("essdee_yrp.work_order_close._stock_dimension_values", return_value={}),
			patch(
				"essdee_yrp.work_order_close.get_job_worker_stock_variant",
				side_effect=lambda _doc, item: item,
			),
			patch("essdee_yrp.work_order_close._record_excess_usage"),
			patch("essdee_yrp.work_order_close.has_close_valuation", return_value=True),
			patch(
				"yrp.yrp.doctype.yrp_delivery_challan.yrp_delivery_challan._get_warehouse_for_supplier",
				return_value="WH-1",
			),
			patch("yrp.stock.utils.get_stock_balance", return_value=(10, 5)),
			patch("yrp.stock.utils.get_conversion_factor", return_value={"conversion_factor": 1}),
			patch(
				"yrp.stock.stock_ledger.make_sl_entries",
				return_value={"entries": {"wo-close:WOD-2": {"sle": "SLE-2", "value": 0.5}}},
			) as make_entries,
			patch("yrp.stock.stock_ledger.enqueue_voucher_repost"),
			patch("yrp.stock.utils.close_voucher_reservations"),
		):
			close_work_order("WO-1", sd_close_reason="Cutting Shortage")

		entries = make_entries.call_args.args[0]
		self.assertEqual([entry["voucher_detail_no"] for entry in entries], ["WOD-2"])
		self.assertEqual(entries[0]["qty"], -0.1)
		self.assertEqual(residual.stock_update, 1.2)

	def test_output_sle_must_be_an_active_receipt_owned_by_mapped_grn(self):
		output = {
			"output_receipt_sle": "SLE-WRONG",
			"output_voucher": "GRN-1",
			"output_detail": "GRN-ITEM-1",
			"output_item": "OUTPUT-VARIANT",
		}
		with patch.object(frappe.db, "get_value", return_value=None) as get_value:
			with self.assertRaisesRegex(frappe.ValidationError, "active owned GRN receipt"):
				_get_owned_output_sle(output)

		filters = get_value.call_args.args[1]
		self.assertEqual(filters["voucher_type"], "YRP Goods Received Note")
		self.assertEqual(filters["voucher_no"], "GRN-1")
		self.assertNotIn("voucher_detail_no", filters)
		self.assertEqual(filters["item"], "OUTPUT-VARIANT")
		self.assertEqual(filters["is_cancelled"], 0)

	def test_repeated_close_with_no_excess_is_a_read_only_success(self):
		doc = frappe._dict(
			name="WO-CLOSED",
			docstatus=1,
			open_status="Close",
			deliverables=[],
		)
		doc.check_permission = MagicMock()

		def sql(query, *args, **kwargs):
			return [[0]] if "COALESCE(SUM(qty)" in query else []

		with (
			patch.object(frappe.db, "sql", side_effect=sql),
			patch.object(frappe, "get_doc", return_value=doc),
			patch("yrp.stock.stock_ledger.make_sl_entries") as make_entries,
		):
			result = close_work_order("WO-CLOSED", sd_close_reason="NA")

		self.assertEqual(result, {"status": "Close", "deducted_qty": 0.0})
		make_entries.assert_not_called()

	def test_manager_close_propagates_stock_period_rejection_before_save(self):
		doc, _row = self._manager_close_doc()
		with (
			patch.object(frappe.db, "sql"),
			patch.object(frappe, "get_doc", return_value=doc),
			patch("essdee_yrp.work_order_close._is_wo_close_manager", return_value=True),
			patch("essdee_yrp.work_order_close._validate_wo_close"),
			patch("essdee_yrp.work_order_close._validate_internal_transfers_complete"),
			patch(
				"essdee_yrp.work_order_close._stock_dimension_values",
				return_value={"lot": "LOT-1", "received_type": "Accepted"},
			),
			patch(
				"essdee_yrp.work_order_close._get_excess_output_allocations",
				return_value=[
					{
						"output_receipt_sle": "SLE-OUTPUT-1",
						"output_voucher": "GRN-1",
						"output_detail": "GRN-ITEM-1",
						"output_item": "OUTPUT-VARIANT",
						"allocation_weight": 2,
					}
				],
			),
			patch(
				"yrp.yrp.doctype.yrp_delivery_challan.yrp_delivery_challan._get_warehouse_for_supplier",
				return_value="WH-1",
			),
			patch(
				"yrp.stock.utils.get_conversion_factor",
				return_value={"conversion_factor": 1, "stock_uom": "Piece"},
			),
			patch("yrp.stock.utils.get_stock_balance", return_value=(300, 12)),
			patch(
				"yrp.stock.stock_ledger.make_sl_entries",
				side_effect=frappe.ValidationError("Stock valuation period is closed"),
			),
			patch("essdee_yrp.work_order_close.nowdate", return_value="2026-08-26"),
			patch("essdee_yrp.work_order_close.nowtime", return_value="17:30:00"),
		):
			with self.assertRaisesRegex(frappe.ValidationError, "period is closed"):
				close_work_order("WO-1", sd_close_reason="Sewing Shortage")

		doc.save.assert_not_called()


def _unconsumed_accessory_sql(query, *args, **kwargs):
	if "d.work_order_deliverable = %s" in query:
		return []
	if "sle.qty AS allocation_weight" in query:
		return [
			frappe._dict(
				output_receipt_sle=f"SLE-{size}",
				output_voucher="GRN-1",
				output_detail=f"GRN-ITEM-{size}",
				output_item=f"GARMENT-{size}",
				allocation_weight=qty,
			)
			for size, qty in (("M", 4), ("L", 5))
		]
	return [["has-lineage"]]


def _output_receipt(doctype, filters, *args, **kwargs):
	return frappe._dict(item=filters["item"], qty={"SLE-M": 4, "SLE-L": 5}[filters["name"]], rate=50)


def _record_excess_usage(_doc, plan):
	plan["audit_row"] = frappe._dict(name=f"AUDIT-{plan['deliverable'].name}")
	return plan["audit_row"]


def _db_get_value(real_get_value, doctype, *args, **kwargs):
	if doctype == "YRP Stock Ledger Entry":
		return frappe._dict(item="OUTPUT-ITEM", qty=10, rate=30)
	return real_get_value(doctype, *args, **kwargs)


def _work_order(rows):
	doc = frappe._dict(
		name="WO-TEST",
		doctype="YRP Work Order",
		docstatus=1,
		open_status="Open",
		supplier="SUPPLIER-1",
		deliverables=rows,
	)
	doc.save = MagicMock()
	doc.check_permission = MagicMock()
	return doc


def _close_patches(doc, *, balance=(20, 20), has_close_valuation=False):
	real_get_value = frappe.db.get_value
	return (
		patch.object(frappe.db, "sql"),
		patch("essdee_yrp.work_order_close.has_close_valuation", return_value=has_close_valuation),
		patch("essdee_yrp.work_order_close.frappe.get_doc", return_value=doc),
		patch("essdee_yrp.work_order_close._is_wo_close_manager", return_value=True),
		patch("essdee_yrp.work_order_close._validate_wo_close"),
		patch("essdee_yrp.work_order_close._validate_internal_transfers_complete"),
		patch("essdee_yrp.work_order_close._apply_close_details"),
		patch(
			"yrp.yrp.doctype.yrp_delivery_challan.yrp_delivery_challan._get_warehouse_for_supplier",
			return_value="SUPPLIER-WH",
		),
		patch(
			"essdee_yrp.work_order_close._stock_dimension_values",
			return_value={"received_type": "Accepted"},
		),
		patch("yrp.stock.utils.get_stock_balance", return_value=balance),
		patch("yrp.stock.stock_ledger.enqueue_voucher_repost"),
		patch("yrp.stock.utils.close_voucher_reservations"),
		patch(
			"essdee_yrp.work_order_close._get_excess_output_allocations",
			return_value=[
				{"output_receipt_sle": "SLE-OUTPUT", "output_voucher": "GRN-1",
				 "output_detail": "GRNI-1", "output_item": "OUTPUT-ITEM", "allocation_weight": 1}
			],
		),
		patch(
			"essdee_yrp.work_order_close._record_excess_usage",
			side_effect=_record_excess_usage,
		),
		patch.object(
			frappe.db,
			"get_value",
			side_effect=lambda doctype, *args, **kwargs: _db_get_value(
				real_get_value, doctype, *args, **kwargs
			),
		),
		patch(
			"yrp.yrp_stock.doctype.yrp_stock_valuation_adjustment.yrp_stock_valuation_adjustment.register_production_links"
		),
		patch(
			"yrp.yrp_stock.doctype.yrp_stock_valuation_adjustment.yrp_stock_valuation_adjustment.create_adjustment"
		),
		patch("essdee_yrp.work_order_close.nowdate", return_value="2026-08-11"),
		patch("essdee_yrp.work_order_close.nowtime", return_value="10:00:00"),
	)


class TestEssdeeWorkOrderClose(UnitTestCase):
	def setUp(self):
		# flt(..., precision) reads the rounding method; load it before tests mock frappe.db.sql.
		frappe.get_system_settings("rounding_method")
		precision = patch("essdee_yrp.work_order_close.get_stock_qty_precision", return_value=3)
		precision.start()
		self.addCleanup(precision.stop)

	def test_close_fails_in_full_before_posting_when_duplicate_rows_exceed_stock(self):
		rows = [
			frappe._dict(
				name="DEL-1",
				idx=1,
				item_variant="YARN-BLUE",
				qty=8,
				pending_quantity=0,
				stock_update=0,
				uom="Kg",
				valuation_rate=20,
				rate=0,
			),
			frappe._dict(
				name="DEL-2",
				idx=2,
				item_variant="YARN-BLUE",
				qty=8,
				pending_quantity=0,
				stock_update=0,
				uom="Kg",
				valuation_rate=20,
				rate=0,
			),
		]
		doc = _work_order(rows)
		with ExitStack() as stack:
			for context in _close_patches(doc, balance=(10, 20)):
				stack.enter_context(context)
			stack.enter_context(patch(
				"yrp.stock.utils.get_conversion_factor",
				return_value={"conversion_factor": 1, "stock_uom": "Kg"},
			))
			make_sl_entries = stack.enter_context(
				patch("yrp.stock.stock_ledger.make_sl_entries")
			)
			with self.assertRaisesRegex(frappe.ValidationError, "requires 8.*only 2"):
				close_work_order("WO-TEST", sd_close_reason="NA")

		make_sl_entries.assert_not_called()
		self.assertEqual(rows[0].stock_update, 0)
		self.assertEqual(rows[1].stock_update, 0)

	def test_close_writes_off_balance_when_shortfall_is_only_rounding(self):
		row = frappe._dict(
			name="DEL-1",
			idx=1,
			item_variant="YARN-GREIGE",
			qty=2220,
			pending_quantity=0,
			stock_update=1962.095398,
			uom="Kg",
			valuation_rate=300,
			rate=0,
		)
		doc = _work_order([row])
		with ExitStack() as stack:
			for context in _close_patches(doc, balance=(257.904602, 300)):
				stack.enter_context(context)
			stack.enter_context(patch(
				"yrp.stock.utils.get_conversion_factor",
				return_value={"conversion_factor": 1, "stock_uom": "Kg"},
			))
			make_sl_entries = stack.enter_context(patch("yrp.stock.stock_ledger.make_sl_entries"))
			make_sl_entries.return_value = {
				"entries": {"wo-close:DEL-1": {"sle": "SLE-EXCESS-1", "qty": -257.904602, "value": 77371.38}}
			}
			close_work_order("WO-TEST", sd_close_reason="NA")

		self.assertEqual(make_sl_entries.call_args.args[0][0]["qty"], -257.904602)
		self.assertAlmostEqual(row.stock_update, 2220, places=6)

	def test_close_still_fails_when_shortfall_exceeds_rounding(self):
		row = frappe._dict(
			name="DEL-1",
			idx=1,
			item_variant="YARN-GREIGE",
			qty=2220,
			pending_quantity=0,
			stock_update=1962.095398,
			uom="Kg",
			valuation_rate=300,
			rate=0,
		)
		doc = _work_order([row])
		with ExitStack() as stack:
			for context in _close_patches(doc, balance=(257.903, 300)):
				stack.enter_context(context)
			stack.enter_context(patch(
				"yrp.stock.utils.get_conversion_factor",
				return_value={"conversion_factor": 1, "stock_uom": "Kg"},
			))
			make_sl_entries = stack.enter_context(patch("yrp.stock.stock_ledger.make_sl_entries"))
			with self.assertRaisesRegex(frappe.ValidationError, "requires 257.905.*only 257.903"):
				close_work_order("WO-TEST", sd_close_reason="NA")

		make_sl_entries.assert_not_called()

	def test_close_uses_stock_uom_and_actual_fifo_value_for_adjustment(self):
		row = frappe._dict(
			name="DEL-1",
			idx=1,
			item_variant="YARN-CONE",
			qty=8,
			pending_quantity=0,
			stock_update=0,
			uom="Cone",
			valuation_rate=18,
			rate=0,
		)
		doc = _work_order([row])
		with ExitStack() as stack:
			for context in _close_patches(doc):
				stack.enter_context(context)
			stack.enter_context(patch(
				"yrp.stock.utils.get_conversion_factor",
				return_value={"conversion_factor": 2, "stock_uom": "Kg"},
			))
			make_sl_entries = stack.enter_context(
				patch("yrp.stock.stock_ledger.make_sl_entries")
			)
			create_adjustment = stack.enter_context(patch(
				"yrp.yrp_stock.doctype.yrp_stock_valuation_adjustment.yrp_stock_valuation_adjustment.create_adjustment"
			))
			make_sl_entries.return_value = {
				"entries": {
					"wo-close:DEL-1": {
						"sle": "SLE-EXCESS-1",
						"qty": 16,
						"value": 352,
						"rate": 22,
					}
				}
			}
			result = close_work_order("WO-TEST", sd_close_reason="NA")

		entry = make_sl_entries.call_args.args[0][0]
		self.assertEqual(entry["qty"], -16)
		self.assertEqual(entry["uom"], "Kg")
		self.assertTrue(make_sl_entries.call_args.kwargs["return_details"])
		self.assertTrue(make_sl_entries.call_args.kwargs["force_inline"])
		self.assertEqual(row.stock_update, 8)
		self.assertEqual(result, {"status": "Close", "deducted_qty": 16.0})
		allocation = create_adjustment.call_args.kwargs["allocations"][0]
		self.assertEqual(allocation["source_sle"], "SLE-EXCESS-1")
		self.assertEqual(allocation["difference"], 352)
		# A close after a reopen must not reuse the reversed adjustment's key.
		self.assertEqual(
			create_adjustment.call_args.kwargs["idempotency_key"], "YRP Work Order:WO-TEST:close:SLE-EXCESS-1"
		)

	def test_close_after_reopen_posts_stock_but_keeps_the_first_close_valuation(self):
		row = frappe._dict(
			name="DEL-1",
			idx=1,
			item_variant="YARN-CONE",
			qty=8,
			pending_quantity=0,
			stock_update=0,
			uom="Cone",
			valuation_rate=18,
			rate=0,
		)
		doc = _work_order([row])
		svc = "yrp.yrp_stock.doctype.yrp_stock_valuation_adjustment.yrp_stock_valuation_adjustment"
		with ExitStack() as stack:
			for context in _close_patches(doc, has_close_valuation=True):
				stack.enter_context(context)
			stack.enter_context(patch(
				"yrp.stock.utils.get_conversion_factor",
				return_value={"conversion_factor": 1, "stock_uom": "Cone"},
			))
			make_sl_entries = stack.enter_context(patch("yrp.stock.stock_ledger.make_sl_entries"))
			register_links = stack.enter_context(patch(f"{svc}.register_production_links"))
			create_adjustment = stack.enter_context(patch(f"{svc}.create_adjustment"))
			make_sl_entries.return_value = {
				"entries": {"wo-close:DEL-1": {"sle": "SLE-RECLOSE", "qty": 8, "value": 144, "rate": 18}}
			}
			result = close_work_order("WO-TEST", sd_close_reason="NA")

		self.assertEqual(make_sl_entries.call_args.args[0][0]["qty"], -8)
		self.assertEqual(row.stock_update, 8)
		self.assertEqual(result, {"status": "Close", "deducted_qty": 8.0})
		register_links.assert_not_called()
		create_adjustment.assert_not_called()
