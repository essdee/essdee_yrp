from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import frappe
from frappe.tests import UnitTestCase

from essdee_yrp.grn_fg_stock import (
	can_create_fg_stock,
	cancel_fg_stock_entry_for_grn,
	create_fg_stock_entry_for_grn,
	normalize_and_validate_fg_stock_payload,
	serialize_fg_stock_payload,
)


class TestGrnFgStock(UnitTestCase):
	def test_can_create_fg_stock_checks_grn_state_and_permissions(self):
		with (
			patch("essdee_yrp.grn_fg_stock.has_fg_stock_fields", return_value=True),
			patch.object(frappe, "has_permission", return_value=True),
		):
			self.assertTrue(can_create_fg_stock(frappe._dict(docstatus=0, against="YRP Work Order", against_id="WO-1")))
			self.assertFalse(can_create_fg_stock(frappe._dict(docstatus=1, against="YRP Work Order", against_id="WO-1")))
			self.assertFalse(can_create_fg_stock(frappe._dict(docstatus=0, against="Purchase Order", against_id="PO-1")))
			self.assertFalse(can_create_fg_stock(frappe._dict(docstatus=0, against="YRP Work Order", against_id="WO-1", is_return=1)))

		with (
			patch("essdee_yrp.grn_fg_stock.has_fg_stock_fields", return_value=True),
			patch.object(frappe, "has_permission", side_effect=lambda dt, ptype="read", **kw: dt != "SD YRP FG Stock Entry"),
		):
			self.assertFalse(can_create_fg_stock(frappe._dict(docstatus=0, against="YRP Work Order", against_id="WO-1")))

	def test_normalize_and_validate_fg_stock_payload(self):
		raw = {
			"warehouse": "WH-FG",
			"posting_date": "2026-12-22",
			"posting_time": "11:30:00",
			"supplier": "SUP-1",
			"lot": "LOT-1",
			"items": [
				{"item": "Tee", "attributes": {"Size": "M"}, "qty": 5, "uom": "Nos", "received_type": "Accepted"},
				{"item": "Tee", "attributes": {"Size": "L"}, "qty": 0, "uom": "Nos", "received_type": "Accepted"},
			],
		}
		with patch.object(frappe.db, "exists", return_value="WH-FG"):
			normalized = normalize_and_validate_fg_stock_payload(raw)

		self.assertEqual(normalized["warehouse"], "WH-FG")
		self.assertEqual(len(normalized["items"]), 1)
		self.assertEqual(normalized["items"][0]["qty"], 5.0)
		self.assertIsNone(normalize_and_validate_fg_stock_payload(None))

		with patch.object(frappe.db, "exists", return_value="WH-FG"):
			with self.assertRaises(frappe.ValidationError):
				normalize_and_validate_fg_stock_payload({**raw, "items": [{"item": "Tee", "qty": 0}]})

	def test_create_fg_stock_issues_offsetting_stock_entry_and_enforces_permissions(self):
		payload = {
			"warehouse": "WH-FG",
			"posting_date": "2026-12-22",
			"posting_time": "11:30:00",
			"supplier": "SUP-1",
			"lot": "LOT-1",
			"dc_number": "DC-1",
			"received_by": "Operator",
			"comments": "Auto FG",
			"items": [
				# Draft GRN popup only carries process cost (1.5/Box), while landed SLE rate is 5.0/pc * 5 pcs/Box = 25.0/Box.
				{"item": "Tee", "attributes": {"Size": "M"}, "qty": 8, "uom": "Box", "rate": 1.5, "received_type": "Accepted", "lot": "LOT-1"}
			],
		}
		grn = frappe._dict(
			name="GRN-1",
			supplier="SUP-1",
			lot="LOT-1",
			is_internal_unit=0,
			to_warehouse="WH-STORE",
			posting_date="2026-12-22",
			posting_time="11:30:00",
			items=[
				frappe._dict(
					name="GRNI-1",
					item_variant="Tee-M",
					quantity=10,
					ste_received_quantity=0,
					uom="Box",
					rate=1.5,
					lot="LOT-1",
					received_type="Accepted",
				)
			],
			sd_loose_piece_items=[],
			sd_fg_stock_entry_payload=serialize_fg_stock_payload(payload),
			sd_fg_stock_entry=None,
		)
		grn.db_set = MagicMock()

		issue_rows = []
		issue_doc = SimpleNamespace(
			name="YRP-STE-ISSUE-1",
			flags=frappe._dict(),
			append=lambda _t, row: issue_rows.append(row),
			insert=MagicMock(),
			submit=MagicMock(),
		)
		fg_rows = []
		fg_fields = {}
		fg_doc = SimpleNamespace(
			name="FG-STE-0001",
			lot="LOT-1",
			flags=frappe._dict(),
			update=lambda d: fg_fields.update(d),
			append=lambda _t, row: fg_rows.append(row),
			insert=MagicMock(),
			submit=MagicMock(),
		)

		def fake_new_doc(doctype):
			return issue_doc if doctype == "YRP Stock Entry" else fg_doc

		detail_meta = SimpleNamespace(get_field=lambda fn: fn in {"lot", "received_type"})
		issue_sles = [
			frappe._dict(item="Tee-M", qty=-40.0, stock_value_difference=-200.0, outgoing_rate=5.0, valuation_rate=5.0)
		]
		with (
			patch("essdee_yrp.grn_fg_stock.has_fg_stock_fields", return_value=True),
			patch("essdee_yrp.grn_fg_stock._validate_warehouse_user") as wh_check,
			patch("essdee_yrp.grn_fg_stock.get_dimension_fieldnames", return_value=["lot", "received_type"]),
			patch("essdee_yrp.grn_fg_stock._uom_conversion_factor", return_value=5.0),
			patch.object(frappe, "has_permission", return_value=True),
			patch.object(frappe, "get_meta", return_value=detail_meta),
			patch.object(frappe, "get_all", return_value=issue_sles),
			patch.object(frappe.db, "exists", side_effect=lambda dt, name: name if dt == "Warehouse" else None),
			patch("essdee_yrp.grn_fg_stock._resolve_or_create_variant", return_value="Tee-M"),
			patch.object(frappe, "new_doc", side_effect=fake_new_doc),
		):
			created = create_fg_stock_entry_for_grn(grn)

		self.assertEqual(created, "FG-STE-0001")
		wh_check.assert_called_once_with("WH-FG")

		# Offsetting Material Issue moves -8 Box out of WH-STORE (LOT-1) without ignore_permissions.
		self.assertEqual(issue_doc.purpose, "Material Issue")
		self.assertEqual(issue_doc.from_warehouse, "WH-STORE")
		self.assertEqual(issue_doc.against, "YRP Goods Received Note")
		self.assertEqual(issue_doc.against_id, "GRN-1")
		self.assertFalse(issue_doc.flags.get("ignore_permissions"))
		issue_doc.insert.assert_called_once_with()
		issue_doc.submit.assert_called_once_with()
		self.assertEqual(len(issue_rows), 1)
		self.assertEqual((issue_rows[0]["item"], issue_rows[0]["qty"], issue_rows[0]["lot"]), ("Tee-M", 8.0, "LOT-1"))

		# FG Stock Entry links the offsetting Stock Entry, submits WITHOUT ignore_permissions,
		# and carries the exact landed valuation rate (5.0/pc * 5 pcs/Box = 25.0/Box), not process cost (1.5).
		self.assertEqual(fg_fields["stock_entry"], "YRP-STE-ISSUE-1")
		self.assertFalse(fg_doc.flags.get("ignore_permissions"))
		fg_doc.insert.assert_called_once_with()
		fg_doc.submit.assert_called_once_with()
		grn.db_set.assert_called_once_with("sd_fg_stock_entry", "FG-STE-0001", update_modified=False)
		self.assertEqual(len(fg_rows), 1)
		self.assertEqual((fg_rows[0]["item_variant"], fg_rows[0]["qty"], fg_rows[0]["rate"]), ("Tee-M", 8.0, 25.0))
		self.assertEqual(fg_rows[0]["allow_zero_valuation_rate"], 0)

	def test_create_fg_stock_rejects_qty_exceeding_grn_and_blocks_unauthorized_warehouse(self):
		payload = {
			"warehouse": "WH-FG",
			"posting_date": "2026-12-22",
			"posting_time": "11:30:00",
			"items": [{"item": "Tee", "attributes": {"Size": "M"}, "qty": 15, "uom": "Nos", "received_type": "Accepted"}],
		}
		grn = frappe._dict(
			name="GRN-1",
			lot="LOT-1",
			to_warehouse="WH-STORE",
			items=[frappe._dict(name="GRNI-1", item_variant="Tee-M", quantity=10, ste_received_quantity=0, uom="Nos", lot="LOT-1", received_type="Accepted")],
			sd_loose_piece_items=[],
			sd_fg_stock_entry_payload=serialize_fg_stock_payload(payload),
			sd_fg_stock_entry=None,
		)
		with (
			patch("essdee_yrp.grn_fg_stock.has_fg_stock_fields", return_value=True),
			patch("essdee_yrp.grn_fg_stock._validate_warehouse_user"),
			patch("essdee_yrp.grn_fg_stock.get_dimension_fieldnames", return_value=["lot", "received_type"]),
			patch.object(frappe, "has_permission", return_value=True),
			patch.object(frappe.db, "exists", side_effect=lambda dt, name: name if dt == "Warehouse" else None),
			patch("essdee_yrp.grn_fg_stock._resolve_or_create_variant", return_value="Tee-M"),
			self.assertRaisesRegex(frappe.ValidationError, "exceeds received quantity"),
		):
			create_fg_stock_entry_for_grn(grn)

		# Unauthorized warehouse user is blocked immediately.
		with (
			patch("essdee_yrp.grn_fg_stock.has_fg_stock_fields", return_value=True),
			patch("essdee_yrp.grn_fg_stock._validate_warehouse_user", side_effect=frappe.PermissionError("Not permitted")),
			patch.object(frappe, "has_permission", return_value=True),
			patch.object(frappe.db, "exists", side_effect=lambda dt, name: name if dt == "Warehouse" else None),
			self.assertRaises(frappe.PermissionError),
		):
			create_fg_stock_entry_for_grn(grn)

	def test_cancel_fg_stock_cancels_fg_doc_then_offsetting_material_issue_without_bypass(self):
		grn = frappe._dict(
			name="GRN-1",
			is_internal_unit=1,
			total_received_quantity=10.0,
			ste_transferred=8.0,
			items=[frappe._dict(name="GRNI-1", ste_received_quantity=8.0)],
			sd_loose_piece_items=[],
			sd_fg_stock_entry="FG-STE-0001",
		)
		call_order = []
		fg_doc = SimpleNamespace(
			name="FG-STE-0001",
			docstatus=1,
			stock_entry="YRP-STE-ISSUE-1",
			flags=frappe._dict(),
			ignore_linked_doctypes=(),
			get=lambda k: "YRP-STE-ISSUE-1" if k == "stock_entry" else None,
			check_permission=MagicMock(),
			cancel=MagicMock(side_effect=lambda: call_order.append("fg")),
		)
		issue_doc = SimpleNamespace(
			name="YRP-STE-ISSUE-1",
			docstatus=1,
			items=[frappe._dict(against="YRP Goods Received Note Item", against_id_detail="GRNI-1", qty=8.0)],
			flags=frappe._dict(),
			ignore_linked_doctypes=(),
			get=lambda k: [frappe._dict(against="YRP Goods Received Note Item", against_id_detail="GRNI-1", qty=8.0)] if k == "items" else None,
			check_permission=MagicMock(),
			cancel=MagicMock(side_effect=lambda: call_order.append("issue")),
		)

		def fake_get_doc(doctype, name):
			return fg_doc if doctype == "SD YRP FG Stock Entry" else issue_doc

		with (
			patch("essdee_yrp.grn_fg_stock.has_fg_stock_fields", return_value=True),
			patch.object(frappe.db, "exists", return_value=True),
			patch.object(frappe, "get_doc", side_effect=fake_get_doc),
			patch.object(frappe.db, "set_value") as set_value_mock,
		):
			cancel_fg_stock_entry_for_grn(grn)

		self.assertEqual(call_order, ["fg", "issue"])
		self.assertFalse(fg_doc.flags.get("ignore_permissions"))
		self.assertFalse(issue_doc.flags.get("ignore_permissions"))
		fg_doc.check_permission.assert_called_once_with("cancel")
		issue_doc.check_permission.assert_called_once_with("cancel")
		self.assertIn("YRP Goods Received Note", fg_doc.ignore_linked_doctypes)
		self.assertIn("YRP Goods Received Note", issue_doc.ignore_linked_doctypes)
		self.assertIn("SD YRP FG Stock Entry", issue_doc.ignore_linked_doctypes)
		self.assertAlmostEqual(grn.ste_transferred, 0.0)
		self.assertEqual(grn.transfer_complete, 0)
		self.assertTrue(set_value_mock.called)

	def test_duplicate_grn_workspace_omits_loose_piece_and_fg_stock(self):
		from essdee_yrp.fabric_store.documents.goods_received_note import (
			get_goods_received_note_workspace,
		)

		original = frappe._dict(
			name="YRP-GRN-0001",
			against="YRP Work Order",
			against_id="WO-1",
			delivery_challan="DC-1",
			supplier="SUP-1",
			sd_fg_stock_entry="FG-STE-0001",
			sd_fg_stock_entry_payload=serialize_fg_stock_payload(
				{
					"warehouse": "WH-FG",
					"posting_date": "2026-12-22",
					"posting_time": "11:30:00",
					"items": [{"item": "Tee", "qty": 5}],
				}
			),
			sd_loose_piece_items=[
				frappe._dict(item_variant="ITEM-V1", lot="LOT-1", received_type="Accepted", quantity=3)
			],
		)
		duplicate_doc = frappe._dict()
		duplicate_doc.set = lambda field, value: duplicate_doc.__setitem__(field, value)
		captured = {}

		def fake_new_workspace(doc, defaults, can_submit):
			captured["doc"] = doc
			return {
				"record": {"sd_fg_stock_entry": doc.get("sd_fg_stock_entry")},
				"values": {"sd_fg_stock_entry": doc.get("sd_fg_stock_entry")},
				"loose_piece_items": doc.get("sd_loose_piece_items") or [],
				"fg_stock_payload": doc.get("sd_fg_stock_entry_payload"),
			}

		with (
			patch.object(frappe, "has_permission", return_value=True),
			patch(
				"essdee_yrp.fabric_store.documents.goods_received_note._get_grn",
				return_value=original,
			),
			patch(
				"essdee_yrp.fabric_store.documents.goods_received_note._special_source_context",
				return_value={"active": False},
			),
			patch(
				"essdee_yrp.fabric_store.documents.goods_received_note._onload_matrices",
				return_value=([], []),
			),
			patch(
				"essdee_yrp.fabric_store.documents.goods_received_note._purchase_order_lot_context",
				return_value={},
			),
			patch(
				"essdee_yrp.fabric_store.documents.goods_received_note.has_loose_piece_table",
				return_value=True,
			),
			patch(
				"essdee_yrp.fabric_store.documents.goods_received_note.has_fg_stock_fields",
				return_value=True,
			),
			patch.object(frappe, "new_doc", return_value=duplicate_doc),
			patch(
				"essdee_yrp.fabric_store.documents.goods_received_note._new_workspace",
				side_effect=fake_new_workspace,
			),
		):
			workspace = get_goods_received_note_workspace(source={"duplicate_from": "YRP-GRN-0001"})

		self.assertEqual(captured["doc"].get("sd_loose_piece_items"), [])
		self.assertIsNone(captured["doc"].get("sd_fg_stock_entry"))
		self.assertIsNone(captured["doc"].get("sd_fg_stock_entry_payload"))
		self.assertEqual(workspace["loose_piece_items"], [])
		self.assertIsNone(workspace["fg_stock_payload"])
		self.assertIsNone(workspace["record"]["sd_fg_stock_entry"])
		self.assertIsNone(workspace["values"]["sd_fg_stock_entry"])
