from __future__ import annotations

import unittest

from essdee_yrp.migration.engine import MigrationError, transform_document
from essdee_yrp.migration.planner import build_schema_analysis
from essdee_yrp.patches.move_process_allowance_to_base_field import (
	choose_excess_percentage,
)


class ReviewedTransformerTest(unittest.TestCase):
	@classmethod
	def setUpClass(cls):
		cls.plan, _payload = build_schema_analysis()

	def test_stock_entry_child_reference_uses_parent_context(self):
		row = {"doctype": "Stock Entry Detail", "name": "STE-ROW", "against_id_detail": "REF-ROW"}
		for against, purpose, child in (
			("Delivery Challan", "DC Completion", "YRP Delivery Challan Item"),
			("Goods Received Note", "GRN Completion", "YRP Goods Received Note Item"),
		):
			with self.subTest(against=against):
				result = transform_document(
					row,
					self.plan,
					parent_document={"against": against, "purpose": purpose, "against_id": "REF-PARENT"},
				)
				self.assertEqual(result["against"], child)
				self.assertEqual(result["against_id_detail"], "REF-ROW")
		for parent in (
			None,
			{},
			{"against": "Delivery Challan", "purpose": "Material Issue", "against_id": "REF"},
		):
			with self.subTest(parent=parent), self.assertRaises(MigrationError):
				transform_document(row, self.plan, parent_document=parent)
		blank = transform_document({**row, "against_id_detail": ""}, self.plan)
		self.assertFalse(blank.get("against"))
		self.assertNotIn("against", row)

	def test_sms_roles_preserve_identity_and_permissions(self):
		role = {
			"doctype": "Has Role",
			"name": "sms-role-1",
			"parent": "SMS Settings",
			"parenttype": "SMS Settings",
			"parentfield": "allowed_roles",
			"idx": 1,
			"role": "System Manager",
		}
		doc = {
			"doctype": "SMS Settings",
			"name": "SMS Settings",
			"allowed_roles": [role],
			"sms_gateway_url": "https://sms.example.test",
			"message_parameter": "message",
		}
		result = transform_document(doc, self.plan)
		self.assertEqual(result["allowed_roles"], [role])
		self.assertEqual(result["sms_gateway_url"], doc["sms_gateway_url"])
		self.assertEqual(doc["allowed_roles"], [role])
		for changes in ({"parenttype": "User"}, {"doctype": "Unknown Child"}, {"new_permission": "enabled"}):
			with self.subTest(changes=changes), self.assertRaises(MigrationError):
				transform_document({**doc, "allowed_roles": [{**role, **changes}]}, self.plan)

	def test_ipd_process_stage_becomes_in_and_out_stage(self):
		row = transform_document(
			{
				"doctype": "IPD Process",
				"name": "ROW-1",
				"process_name": "Printing",
				"stage": "Cut",
			},
			self.plan,
		)
		self.assertEqual((row["in_stage"], row["out_stage"]), ("Cut", "Cut"))

	def test_bill_tracking_cancellation_statuses_are_preserved(self):
		for status in ("Pending Approval", "Cancel Request Approved"):
			with self.subTest(status=status):
				row = transform_document(
					{
						"doctype": "Vendor Bill Tracking",
						"name": f"VBT-{status}",
						"form_status": status,
					},
					self.plan,
				)
				self.assertEqual(row["doctype"], "YRP Bill Tracking")
				self.assertEqual(row["form_status"], status)

	def test_essdee_debit_maps_only_work_order_documents(self):
		row = transform_document(
			{
				"doctype": "Essdee Debit",
				"name": "ED-1",
				"against": "Work Order",
				"against_id": "WO-1",
				"debit_value": 100,
				"reason": "Damage",
			},
			self.plan,
		)
		self.assertEqual((row["doctype"], row["work_order"]), ("YRP Debit", "WO-1"))
		with self.assertRaises(MigrationError):
			transform_document(
				{
					"doctype": "Essdee Debit",
					"name": "ED-2",
					"against": "Lot",
					"against_id": "LOT-1",
				},
				self.plan,
			)

	def test_work_order_track_piece_names_the_migrated_voucher_doctype(self):
		for source, target in (
			("Delivery Challan", "YRP Delivery Challan"),
			("Goods Received Note", "YRP Goods Received Note"),
			("", ""),
		):
			with self.subTest(source=source):
				row = transform_document(
					{
						"doctype": "Work Order Track Piece",
						"name": "WOTP-1",
						"against": source,
						"against_id": "DOC-1",
					},
					self.plan,
				)
				self.assertEqual(row["doctype"], "YRP Work Order Track Piece")
				self.assertEqual(row["against"], target)
				self.assertEqual(row["against_id"], "DOC-1")

	def test_purchase_order_derives_f16_fields_and_status(self):
		row = transform_document(
			{
				"doctype": "Purchase Order",
				"name": "PO-1",
				"default_delivery_location": "S-0001",
				"default_lot": "LOT-1",
				"status": "Partially Delivered",
				"open_status": "Closed",
			},
			self.plan,
		)
		self.assertEqual(row["default_delivery_location"], "S-0001")
		self.assertEqual(row["lot"], "LOT-1")
		self.assertEqual(row["status"], "To Receive")
		self.assertEqual(row["yrp_fulfillment_status"], "Partially Received")
		self.assertEqual(row["open_status"], "Close")

	def test_purchase_order_pending_approval_preserves_status_with_draft_fulfillment(self):
		row = transform_document(
			{
				"doctype": "Purchase Order",
				"name": "PO-PENDING",
				"docstatus": 0,
				"status": "Pending Approval",
				"open_status": "Open",
			},
			self.plan,
		)
		self.assertEqual(row["status"], "Pending Approval")
		self.assertEqual(row["yrp_fulfillment_status"], "Draft")

	def test_purchase_order_telegram_route_survives_settings_migration(self):
		row = transform_document(
			{
				"doctype": "Telegram Approval Settings",
				"name": "Telegram Approval Settings",
				"enabled": 1,
				"routes": [
					{
						"doctype": "Telegram Approval Route",
						"name": "PO-ROUTE",
						"parent": "Telegram Approval Settings",
						"parenttype": "Telegram Approval Settings",
						"parentfield": "routes",
						"enabled": 1,
						"reference_doctype": "Purchase Order",
						"process_type": "Field State",
						"trigger_field": "status",
						"trigger_value": "Pending Approval",
						"group_chat_id": "-100123",
						"approve_action": "Approve PO",
						"reject_action": "Reject PO",
						"target_field": "status",
						"approve_value": "Ordered",
						"reject_value": "Draft",
						"approve_roles": "System Manager",
						"reject_roles": "System Manager",
					}
				],
			},
			self.plan,
		)
		self.assertEqual(row["doctype"], "SD YRP Telegram Approval Settings")
		route = row["routes"][0]
		self.assertEqual(route["doctype"], "SD YRP Telegram Approval Route")
		self.assertEqual(route["reference_doctype"], "Purchase Order")
		self.assertEqual(route["group_chat_id"], "-100123")
		self.assertEqual((route["approve_action"], route["reject_action"]), ("Approve PO", "Reject PO"))
		self.assertEqual((route["approve_value"], route["reject_value"]), ("Ordered", "Draft"))

	def test_finishing_audit_fields_and_accounts_role_are_migration_safe(self):
		legacy = transform_document(
			{
				"doctype": "Finishing Plan",
				"name": "FP-LEGACY",
				"modified": "2026-09-27 14:30:00",
				"fp_status": "OCR Requested",
				"audit_requested_date": None,
				"audit_completed_date": None,
			},
			self.plan,
		)
		self.assertEqual(legacy["doctype"], "SD YRP Finishing Plan")
		self.assertEqual(legacy["fp_status"], "Ready for Audit")
		self.assertEqual(legacy["audit_requested_date"], "2026-09-27")

		current = transform_document(
			{
				"doctype": "Finishing Plan",
				"name": "FP-AUDITED",
				"modified": "2026-09-28 12:00:00",
				"fp_status": "Audit Completed",
				"audit_requested_date": "2026-09-26",
				"audit_completed_date": "2026-09-28",
			},
			self.plan,
		)
		self.assertEqual(current["audit_requested_date"], "2026-09-26")
		self.assertEqual(current["audit_completed_date"], "2026-09-28")

		auto_closed = transform_document(
			{
				"doctype": "Finishing Plan",
				"name": "FP-AUTO-CLOSED",
				"modified": "2026-09-30 12:00:00",
				"fp_status": "Auto Closed",
				"audit_requested_date": "2026-08-26",
				"audit_completed_date": "2026-08-28",
			},
			self.plan,
		)
		self.assertEqual(auto_closed["fp_status"], "Auto Closed")
		self.assertEqual(auto_closed["audit_completed_date"], "2026-08-28")

		settings = transform_document(
			{
				"doctype": "MRP Settings",
				"name": "MRP Settings",
				"accounts_user_role": "Accounts User",
			},
			self.plan,
		)
		self.assertEqual(settings["doctype"], "SD YRP MRP Settings")
		self.assertEqual(settings["accounts_user_role"], "Accounts User")

	def test_finishing_status_since_uses_latest_transition_into_current_status(self):
		versions = [
			{"docname": "FP-1", "creation": "2026-04-01 10:00:00", "data": '{"changed": [["fp_status", "Planned", "Dispatched"]]}'},
			{"docname": "FP-1", "creation": "2026-05-15 12:30:00", "data": {"changed": [["fp_status", "Partially Dispatched", "Dispatched"]]}},
			{"docname": "FP-1", "creation": "2026-06-01 10:00:00", "data": '{"changed": [["other", 1, 2]]}'},
			{"docname": "FP-2", "creation": "2026-07-01 10:00:00", "data": {"changed": [["fp_status", "Planned", "Dispatched"]]}},
			{"docname": "FP-1", "creation": "2026-08-01 10:00:00", "data": "bad-json"},
		]
		row = transform_document({"doctype": "Finishing Plan", "name": "FP-1", "fp_status": "Dispatched", "__migration_fp_status_versions": versions}, self.plan)
		self.assertEqual(row.get("fp_status_since"), "2026-05-15 12:30:00")
		self.assertNotIn("__migration_fp_status_versions", row)

	def test_finishing_status_since_does_not_invent_a_date_without_matching_history(self):
		row = transform_document({"doctype": "Finishing Plan", "name": "FP-1", "fp_status": "Dispatched", "modified": "2026-08-01 10:00:00", "__migration_fp_status_versions": [{"docname": "FP-1", "creation": "2026-05-15 12:30:00", "data": {"changed": [None, 2, [], ["fp_status", "Planned", "Fully Dispatched"]]}}]}, self.plan)
		self.assertIsNone(row.get("fp_status_since"))

	def test_finishing_status_since_normalizes_legacy_ocr_request_after_matching_source_status(self):
		row = transform_document({"doctype": "Finishing Plan", "name": "FP-1", "fp_status": "OCR Requested", "__migration_fp_status_versions": [{"docname": "FP-1", "creation": "2026-05-15 12:30:00", "data": {"changed": [["fp_status", "Dispatched", "OCR Requested"]]}}]}, self.plan)
		self.assertEqual(row["fp_status"], "Ready for Audit")
		self.assertEqual(row.get("fp_status_since"), "2026-05-15 12:30:00")

	def test_purchase_order_item_builds_standard_commercial_shadow_values(self):
		row = transform_document(
			{
				"doctype": "Purchase Order Item",
				"name": "POI-1",
				"item_variant": "LABEL-VARIANT",
				"qty": 25,
				"uom": "Nos",
				"rate": 1.5,
			},
			self.plan,
		)
		self.assertEqual(row["item_name"], "LABEL-VARIANT")
		self.assertEqual(row["stock_uom"], "Nos")
		self.assertEqual(row["conversion_factor"], 1)
		self.assertEqual(row["stock_qty"], 25)
		self.assertEqual(row["amount"], 37.5)
		self.assertEqual(row["discount_amount"], 0)
		self.assertEqual(row["tax_amount"], 0)
		self.assertEqual(row["total_amount"], 37.5)
		self.assertEqual(row["base_rate"], 1.5)
		self.assertEqual(row["base_amount"], 37.5)

	def test_purchase_order_derives_complete_header_totals_from_transformed_items(self):
		row = transform_document(
			{
				"doctype": "Purchase Order",
				"name": "PO-1",
				"status": "Closed",
				"open_status": "Closed",
				"items": [
					{
						"doctype": "Purchase Order Item",
						"name": "POI-1",
						"item_variant": "ITEM-1",
						"qty": 30000,
						"pending_qty": 30000,
						"uom": "Nos",
						"rate": 1.55,
						"tax": "18",
					}
				],
			},
			self.plan,
		)
		self.assertEqual(row["status"], "Closed")
		self.assertEqual(row["yrp_fulfillment_status"], "Closed")
		self.assertEqual(row["total_qty"], 30000)
		self.assertEqual(row["total_stock_qty"], 30000)
		self.assertEqual(row["total"], 46500)
		self.assertEqual(row["total_tax"], 8370)
		self.assertEqual(row["grand_total"], 54870)
		self.assertEqual(row["base_grand_total"], 54870)

	def test_process_additional_allowance_moves_to_base_excess_field(self):
		row = transform_document(
			{
				"doctype": "Process",
				"name": "Cutting",
				"additional_allowance": 300,
			},
			self.plan,
		)
		self.assertEqual(row["wo_excess_allowed_percentage"], 300)
		self.assertEqual(row["item"], "Cutting Charges")
		self.assertNotIn("additional_allowance", row)
		self.assertEqual(choose_excess_percentage(0, 300), 300)
		self.assertEqual(choose_excess_percentage(25, 300), 25)

	def test_work_order_close_reason_maps_to_essdee_owned_field(self):
		row = transform_document(
			{
				"doctype": "Work Order",
				"name": "WO-CLOSED",
				"close_reason": "Others",
				"close_other_reason": "Production stopped",
			},
			self.plan,
		)
		self.assertEqual(row["sd_close_reason"], "Others")
		self.assertEqual(row["close_other_reason"], "Production stopped")
		self.assertNotIn("close_reason", row)

	def test_purchase_order_infers_only_an_unambiguous_header_lot(self):
		single_lot = transform_document(
			{
				"doctype": "Purchase Order",
				"name": "PO-ONE-LOT",
				"default_lot": None,
				"items": [
					{
						"doctype": "Purchase Order Item",
						"name": "ROW-1",
						"lot": "LOT-1",
					}
				],
			},
			self.plan,
		)
		self.assertEqual(single_lot["lot"], "LOT-1")

		multi_lot = transform_document(
			{
				"doctype": "Purchase Order",
				"name": "PO-MULTI-LOT",
				"default_lot": None,
				"items": [
					{
						"doctype": "Purchase Order Item",
						"name": "ROW-1",
						"lot": "LOT-1",
					},
					{
						"doctype": "Purchase Order Item",
						"name": "ROW-2",
						"lot": "LOT-2",
					},
				],
			},
			self.plan,
		)
		self.assertIsNone(multi_lot["lot"])

	def test_grn_infers_only_an_unambiguous_header_lot(self):
		single_lot = transform_document(
			{
				"doctype": "Goods Received Note",
				"name": "GRN-ONE-LOT",
				"lot": None,
				"items": [
					{
						"doctype": "Goods Received Note Item",
						"name": "ROW-1",
						"lot": "LOT-1",
					}
				],
			},
			self.plan,
		)
		self.assertEqual(single_lot["lot"], "LOT-1")

		multi_lot = transform_document(
			{
				"doctype": "Goods Received Note",
				"name": "GRN-MULTI-LOT",
				"lot": None,
				"items": [
					{
						"doctype": "Goods Received Note Item",
						"name": "ROW-1",
						"lot": "LOT-1",
					},
					{
						"doctype": "Goods Received Note Item",
						"name": "ROW-2",
						"lot": "LOT-2",
					},
				],
			},
			self.plan,
		)
		self.assertIsNone(multi_lot["lot"])

	def test_historical_grn_deliverable_lineage_is_never_invented(self):
		row = transform_document(
			{
				"doctype": "GRN Deliverable",
				"name": "LEGACY-CONSUMPTION-1",
				"item_variant": "INPUT-1",
				"quantity": 2,
				"uom": "Kg",
			},
			self.plan,
		)
		self.assertEqual(row["doctype"], "YRP GRN Deliverable")
		self.assertNotIn("goods_received_note_item", row)
		self.assertNotIn("received_item_variant", row)
		self.assertNotIn("consumption_sle", row)
		self.assertNotIn("output_receipt_sle", row)

	def test_explicit_grn_deliverable_lineage_is_preserved(self):
		row = transform_document(
			{
				"doctype": "GRN Deliverable",
				"name": "LINKED-CONSUMPTION-1",
				"item_variant": "INPUT-1",
				"quantity": 2,
				"uom": "Kg",
				"goods_received_note_item": "GRN-ITEM-1",
				"received_item_variant": "OUTPUT-1",
			},
			self.plan,
		)
		self.assertEqual(row["goods_received_note_item"], "GRN-ITEM-1")
		self.assertEqual(row["received_item_variant"], "OUTPUT-1")

	def test_stock_settings_single_preserves_fields_and_in_memory_secrets(self):
		row = transform_document(
			{
				"doctype": "Stock Settings",
				"name": "Stock Settings",
				"transit_warehouse": "S-0165",
				"default_fg_lot": "FG Lot",
				"default_received_type": "Accepted",
				"default_rejected_type": "Rejected",
				"sms_old_database_password": "********",
				"__migration_passwords": {"sms_old_database_password": "test-only"},
			},
			self.plan,
		)
		self.assertEqual(row["name"], "YRP Stock Settings")
		self.assertEqual(row["transit_warehouse"], "S-0165")
		self.assertEqual(row["sms_old_database_password"], "********")
		self.assertEqual(row["__migration_passwords"], {"sms_old_database_password": "test-only"})

	def test_mrp_settings_keeps_installed_aql_and_sewing_configuration(self):
		row = transform_document(
			{
				"doctype": "MRP Settings",
				"name": "MRP Settings",
				"enable_price_validation": 1,
				"default_major_aql_level": "AQL 1.0",
				"auto_send_notifications": [],
				"sewing_plan_input_orders": [
					{
						"doctype": "Sewing Plan Input Order",
						"name": "ROW-2",
					}
				],
			},
			self.plan,
		)
		self.assertEqual(row["enable_price_validation"], 1)
		self.assertEqual(row["default_major_aql_level"], "AQL 1.0")
		self.assertEqual(row["auto_send_notifications"], [])
		self.assertEqual(
			row["sewing_plan_input_orders"],
			[
				{
					"doctype": "SD YRP Sewing Plan Input Order",
					"name": "ROW-2",
				}
			],
		)

	def test_blank_historical_purchase_invoice_against_uses_billed_details(self):
		purchase_order_invoice = transform_document(
			{
				"doctype": "Purchase Invoice",
				"name": "MPI-PO",
				"against": None,
				"pi_work_order_billed_details": [],
			},
			self.plan,
		)
		self.assertEqual(purchase_order_invoice["against"], "Purchase Order")

		work_order_invoice = transform_document(
			{
				"doctype": "Purchase Invoice",
				"name": "MPI-WO",
				"against": None,
				"pi_work_order_billed_details": [
					{
						"doctype": "PI Work Order Billed Detail",
						"name": "ROW-1",
						"work_order": "WO-1",
					}
				],
			},
			self.plan,
		)
		self.assertEqual(work_order_invoice["against"], "YRP Work Order")

	def test_work_order_purchase_invoice_preserves_legacy_commercial_rows(self):
		row = transform_document(
			{
				"doctype": "Purchase Invoice",
				"name": "MPI-WO-RATES",
				"against": "Work Order",
				"items": [
					{
						"doctype": "Purchase Invoice Item",
						"name": "MPI-ITEM-1",
						"item": "Stitching to Checking Expenses",
						"item_group": "Service",
						"lot": "LOT-1",
						"qty": 100,
						"uom": "Nos",
						"actual_rate": 0,
						"rate": 4.5,
					},
				],
				"pi_work_order_billed_details": [
					{
						"doctype": "PI Work Order Billed Detail",
						"name": "BILLED-1",
						"work_order": "WO-1",
					}
				],
			},
			self.plan,
		)
		self.assertEqual(row["essdee_rate_table_source"], "migrated_v1")
		self.assertEqual(row["items"], [])
		self.assertEqual(len(row["essdee_items"]), 1)
		commercial = row["essdee_items"][0]
		self.assertEqual(commercial["source_rate"], 0)
		self.assertEqual(commercial["rate"], 4.5)
		self.assertEqual(commercial["amount"], 450)
		self.assertEqual(commercial["lot"], "LOT-1")
		self.assertEqual(len(commercial["group_key"]), 64)

	def test_purchase_order_invoice_keeps_direct_rows_and_builds_grouped_rows(self):
		row = transform_document(
			{
				"doctype": "Purchase Invoice",
				"name": "MPI-PO-RATES",
				"against": "Purchase Order",
				"items": [
					{
						"doctype": "Purchase Invoice Item",
						"name": "MPI-PO-ITEM-1",
						"item": "INNER-ELASTIC-8MM",
						"item_group": "Purchase Accessories",
						"lot": "Open Lot",
						"qty": 100,
						"uom": "Meter",
						"actual_rate": 0.7,
						"rate": 0.7,
					},
					{
						"doctype": "Purchase Invoice Item",
						"name": "MPI-PO-ITEM-2",
						"item": "INNER-ELASTIC-8MM",
						"item_group": "Purchase Accessories",
						"lot": "Open Lot",
						"qty": 50,
						"uom": "Meter",
						"actual_rate": 0.7,
						"rate": 0.7,
					},
				],
			},
			self.plan,
		)

		self.assertEqual(row["against"], "Purchase Order")
		self.assertEqual(row["essdee_rate_table_source"], "migrated_v1")
		self.assertEqual(len(row["items"]), 2)
		self.assertEqual(len(row["essdee_items"]), 1)
		grouped = row["essdee_items"][0]
		self.assertEqual(grouped["qty"], 150)
		self.assertEqual(grouped["rate"], 0.7)
		self.assertEqual(grouped["amount"], 105)
		self.assertEqual(grouped["lot"], "Open Lot")
		self.assertTrue(all(item["essdee_group_key"] == grouped["group_key"] for item in row["items"]))
		self.assertTrue(all(item["essdee_rate_weight"] == 1 for item in row["items"]))

	def test_old_purchase_order_zero_actual_rate_keeps_distinct_rate_groups(self):
		row = transform_document(
			{
				"doctype": "Purchase Invoice",
				"name": "MPI-PO-OLD-RATES",
				"against": "Purchase Order",
				"items": [
					{
						"doctype": "Purchase Invoice Item",
						"name": "MPI-PO-OLD-1",
						"item": "YARN-GREIGE",
						"lot": None,
						"qty": 780,
						"uom": "Kg",
						"actual_rate": 0,
						"rate": 264,
					},
					{
						"doctype": "Purchase Invoice Item",
						"name": "MPI-PO-OLD-2",
						"item": "YARN-GREIGE",
						"lot": None,
						"qty": 1320,
						"uom": "Kg",
						"actual_rate": 0,
						"rate": 267,
					},
				],
			},
			self.plan,
		)

		self.assertEqual([item["source_rate"] for item in row["items"]], [264, 267])
		self.assertEqual(len(row["essdee_items"]), 2)
		self.assertEqual(
			{item["rate"] for item in row["essdee_items"]},
			{264, 267},
		)

	def test_pre_category_stitching_rows_use_the_legacy_ui_default(self):
		row = transform_document(
			{
				"doctype": "Stiching Item Detail",
				"name": "ROW-1",
				"category": None,
				"stiching_attribute_value": "Sleeve",
			},
			self.plan,
		)
		self.assertEqual(row["category"], "Body")

	def test_legacy_product_item_name_uses_its_existing_style_identity(self):
		row = transform_document(
			{
				"doctype": "Product",
				"name": "34162",
				"style_no": "34162",
				"item_name": None,
			},
			self.plan,
		)
		self.assertEqual(row["item_name"], "34162")

	def test_fully_empty_ipd_process_placeholder_is_not_migrated(self):
		row = transform_document(
			{
				"doctype": "Item Production Detail",
				"name": "IPD-1",
				"ipd_processes": [
					{
						"doctype": "IPD Process",
						"name": "VALID",
						"process_name": "Printing",
						"stage": "Cut",
					},
					{
						"doctype": "IPD Process",
						"name": "EMPTY",
						"process_name": None,
						"stage": None,
					},
				],
			},
			self.plan,
		)
		self.assertEqual([child["name"] for child in row["ipd_processes"]], ["VALID"])

	def test_pre_type_lot_profit_uses_original_manual_costing_behavior(self):
		row = transform_document(
			{
				"doctype": "Lotwise Item Profit",
				"name": "ROW-1",
				"lot": "Not Applicable",
				"lot_costing_type": None,
			},
			self.plan,
		)
		self.assertEqual(row["lot_costing_type"], "Costing")

	def test_flat_item_category_becomes_root_item_type(self):
		row = transform_document(
			{"doctype": "Item Category", "name": "Yarn", "category_name": "Yarn", "disabled": 1},
			self.plan,
		)
		self.assertEqual(row["doctype"], "YRP Item Category")
		self.assertEqual((row["name"], row["category_name"], row["disabled"]), ("Yarn", "Yarn", 1))
		self.assertEqual(row["node_type"], "Item Type")
		self.assertIsNone(row["parent_yrp_item_category"])
		self.assertEqual(row["is_group"], 1)
		self.assertFalse({"lft", "rgt"} & row.keys())

	def test_fg_item_master_links_migrate_unchanged(self):
		for doctype, fieldname in (("Box Sticker Print", "fg_item"), ("Lotwise Item Profit", "item")):
			with self.subTest(doctype=doctype):
				spec = self.plan.specs[doctype]
				self.assertEqual(spec.issues, ())
				self.assertNotIn(fieldname, spec.value_transformers)
				target = {row["fieldname"]: row for row in spec.target_schema["fields"]}
				self.assertEqual(target[fieldname]["options"], "SD YRP FG Item Master")
				row = transform_document(
					{"doctype": doctype, "name": "ROW-1", fieldname: "TEE FG"}, self.plan
				)
				self.assertEqual(row[fieldname], "TEE FG")

	def test_size_type_slot_keeps_the_legacy_value(self):
		row = {"doctype": "FG Item Size Type Detail", "name": "ROW-1", "size": "size 1"}
		self.assertEqual(transform_document(row, self.plan)["size"], "size 1")

	def test_ipd_item_attribute_uses_contextual_child_doctype(self):
		row = transform_document(
			{
				"doctype": "Item Production Detail",
				"name": "IPD-1",
				"item": "ITEM-1",
				"item_attributes": [
					{
						"doctype": "Item Item Attribute",
						"name": "ROW-1",
						"attribute": "Size",
						"mapping": "MAP-1",
					}
				],
			},
			self.plan,
		)
		self.assertEqual(row["item_attributes"][0]["doctype"], "YRP IPD Item Attribute")


class ItemRoleTransformerTest(unittest.TestCase):
	def test_attributed_item_is_template(self):
		from essdee_yrp.migration.transformers import item_to_standard_item

		result = item_to_standard_item(
			{}, {"name": "Fabric", "attributes": [{"attribute": "Colour"}]}, None, None, None
		)
		self.assertEqual(result["has_variants"], 1)
		self.assertIsNone(result["variant_of"])

	def test_attribute_less_item_is_plain(self):
		from essdee_yrp.migration.transformers import item_to_standard_item

		result = item_to_standard_item({}, {"name": "Zipper"}, None, None, None)
		self.assertEqual(result["has_variants"], 0)
		self.assertIsNone(result["variant_of"])

	def test_self_named_empty_variant_is_standalone(self):
		from essdee_yrp.migration.transformers import item_variant_to_standard_item

		result = item_variant_to_standard_item({"name": "Zipper", "item": "Zipper"}, None, None)
		self.assertEqual(result["name"], "Zipper")
		self.assertIsNone(result["variant_of"])
		self.assertEqual(result["attributes"], [])
		self.assertNotIn("_source_item_parent", result)

	def test_differently_named_empty_variant_is_standalone(self):
		from essdee_yrp.migration.transformers import item_variant_to_standard_item

		result = item_variant_to_standard_item({"name": "Zipper-Other", "item": "Zipper"}, None, None)
		self.assertIsNone(result["variant_of"])
		self.assertEqual(result["has_variants"], 0)
		self.assertEqual(result["attributes"], [])
		self.assertNotIn("_source_item_parent", result)

	def test_variant_parent_cannot_be_missing_or_a_variant(self):
		from essdee_yrp.item_roles import resolve_variant_target_role

		for parent, role in ((None, None), ("Parent", "variant")):
			with self.subTest(parent=parent), self.assertRaises(ValueError):
				resolve_variant_target_role("Child", parent, [], role)


if __name__ == "__main__":
	unittest.main()
