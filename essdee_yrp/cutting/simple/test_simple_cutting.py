import json
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import flt, nowdate

from essdee_yrp.bulk_work_order import new_work_order
from essdee_yrp.cutting.simple import add_lot, close, entry, lot_transfer, lot_workspace
from essdee_yrp.cutting.simple.config import add_cut_bundle_cancelled_lot, get_cancelled_lots
from essdee_yrp.cutting.simple.test_fixtures import (
	ensure_cutting_units,
	ensure_simple_cutting_user,
	make_lot,
	make_process_cost,
	make_simple_cutting_fixture,
)

KUNNATHUR = "Cutting Unit Kunnathur"
CHENGAPALLI = "Cutting Unit Chengapalli"
USER = "simplecut.test.kunnathur@essdee.test"
ALL_PANELS = ["Front", "Back", "Sleeve"]


class TestSimpleCutting(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		self.fixture = make_simple_cutting_fixture(KUNNATHUR, user=USER, deliver_qty=20)
		self.lot, self.work_order = self.fixture.lot, self.fixture.work_order
		self.fabric = next(row for row in self.fixture.fabric if "Fabric" in row.item_variant)
		frappe.set_user(USER)

	def tearDown(self):
		frappe.set_user("Administrator")

	def make_entry(self, sizes=None, uom="Piece", panels=None, fabric=None, **kwargs):
		cutter = frappe.get_all("SD YRP Cutter", pluck="name", limit=1)[0]
		return entry.create_simple_entry(
			self.lot,
			self.work_order,
			cutter,
			"Black",
			json.dumps(sizes or [{"size": "M", "qty": 2}]),
			uom,
			json.dumps(panels or ALL_PANELS),
			fabric=json.dumps(fabric or []),
			**kwargs,
		)

	def fabric_used(self, kg):
		return [{"cloth_type": "Main fabric", "colour": "Black", "dia": "34 Dia", "used_weight": kg}]

	def laysheet(self, payload):
		return frappe.get_doc("SD YRP Cutting LaySheet", payload["entries"][0]["laysheet"])

	def deliverable(self):
		return frappe.get_doc("YRP Work Order Deliverables", self.fabric.deliverable_row)

	def test_first_entry_creates_one_plan_and_lists_lot(self):
		self.make_entry()
		plans = frappe.get_all(
			"SD YRP Cutting Plan",
			filters={"lot": self.lot, "is_simple_cutting": 1},
			fields=["cutting_location"],
		)
		self.assertEqual([row.cutting_location for row in plans], ["Kunnathur Cutting"])
		self.assertEqual(frappe.db.get_value("SD YRP Cutting Plan", {"lot": self.lot}, "owner"), USER)
		lots = [row["lot"] for row in lot_workspace.get_simple_lots()["lots"]]
		self.assertEqual(lots.count(self.lot), 1)

	def test_second_entry_reuses_plan(self):
		self.make_entry()
		payload = self.make_entry(sizes=[{"size": "L", "qty": 1}])
		self.assertEqual(frappe.db.count("SD YRP Cutting Plan", {"lot": self.lot, "is_simple_cutting": 1}), 1)
		self.assertEqual([row["lay_no"] for row in payload["entries"]], [2, 1])

	def test_entry_dozen_stored_as_pieces(self):
		cls = self.laysheet(self.make_entry(sizes=[{"size": "M", "qty": 2}], uom="Dozen"))
		self.assertEqual({row.quantity for row in cls.cutting_laysheet_bundles}, {24})
		grn = frappe.get_doc("YRP Goods Received Note", cls.goods_received_note)
		quantities = {row.item_variant.split("-")[-3]: row.quantity for row in grn.items}
		self.assertEqual(quantities, {"Front": 24, "Back": 24, "Sleeve": 48})

	def test_entry_unticked_panels_only_front(self):
		cls = self.laysheet(self.make_entry(panels=["Front"]))
		self.assertEqual(cls.calculated_parts, "Front")
		self.assertEqual([row.part for row in cls.cutting_laysheet_bundles], ["Front"])

	def test_entry_without_fabric_posts_grn_without_consumption(self):
		cls = self.laysheet(self.make_entry())
		self.assertEqual(cls.status, "Label Printed")
		self.assertEqual(cls.approved_by, USER)
		grn = frappe.get_doc("YRP Goods Received Note", cls.goods_received_note)
		self.assertEqual(grn.docstatus, 1)
		self.assertFalse(grn.get("grn_deliverables"))

	def test_entry_with_fabric_consumes_deliverable(self):
		self.make_entry(fabric=self.fabric_used(3))
		self.assertAlmostEqual(flt(self.deliverable().stock_update), 3)
		balance = self.stock_of(self.fabric.item_variant)
		self.assertAlmostEqual(balance, 17)

	def test_entry_fabric_not_on_work_order_fails_loudly(self):
		fabric = [{"cloth_type": "Main fabric", "colour": "Black", "dia": "99 Dia", "used_weight": 1}]
		with self.assertRaisesRegex(frappe.ValidationError, "99 Dia"):
			self.make_entry(fabric=fabric)

	def test_lot_marks_work_order_with_fabric_delivered(self):
		rows = lot_workspace.get_simple_lot(self.lot)["work_orders"]
		self.assertEqual([row["has_fabric_delivered"] for row in rows], [True])

	def test_entry_blocked_without_fabric_delivery_challan(self):
		frappe.set_user("Administrator")
		fixture = make_simple_cutting_fixture(KUNNATHUR, user=USER, deliver=False)
		self.lot, self.work_order = fixture.lot, fixture.work_order
		frappe.set_user(USER)
		with self.assertRaisesRegex(frappe.ValidationError, "No fabric has been delivered"):
			self.make_entry()
		self.assertFalse(frappe.db.exists("SD YRP Cutting Plan", {"lot": fixture.lot}))

	def test_major_colour_fixed_when_major_panel_ticked(self):
		fields = lot_workspace.get_entry_fields(self.lot, self.work_order, json.dumps(ALL_PANELS), "Black")
		self.assertEqual(fields["major_colour"], {"fixed": "Black"})

	def test_major_colour_required_when_major_panel_unticked(self):
		frappe.db.set_value(
			"YRP Item Production Detail", self.fixture.production_detail, "is_same_packing_attribute", 0
		)
		frappe.clear_document_cache("YRP Item Production Detail", self.fixture.production_detail)
		fields = lot_workspace.get_entry_fields(self.lot, self.work_order, json.dumps(["Back"]), "Black")
		self.assertEqual(fields["major_colour"], {"options": ["Black"]})
		with self.assertRaisesRegex(frappe.ValidationError, "Major Colour"):
			self.make_entry(panels=["Back"])
		cls = self.laysheet(self.make_entry(panels=["Back"], major_colour="Black"))
		self.assertEqual(cls.cutting_laysheet_manual_items[0].major_colour, "Black")

	def test_no_bundle_ledger_for_simple_lot(self):
		cls = self.laysheet(self.make_entry())
		self.assertIn(self.lot, get_cancelled_lots())
		self.assertFalse(frappe.db.exists("SD YRP Cut Bundle Movement Ledger", {"voucher_no": cls.name}))

	def test_cut_bundle_cancelled_lot_append_is_idempotent(self):
		frappe.db.set_single_value("SD YRP MRP Settings", "cut_bundle_cancelled_lot", f" A , {self.lot} ,")
		add_cut_bundle_cancelled_lot(self.lot)
		add_cut_bundle_cancelled_lot("B")
		self.assertEqual(get_cancelled_lots(), ["A", self.lot, "B"])

	def test_cancel_entry_reverses_grn_bundles_marker(self):
		cls = self.laysheet(self.make_entry(fabric=self.fabric_used(3)))
		grn = cls.goods_received_note
		entry.cancel_simple_entry(cls.name)
		cls.reload()
		self.assertEqual(cls.status, "Cancelled")
		self.assertEqual(frappe.db.get_value("YRP Goods Received Note", grn, "docstatus"), 2)
		self.assertEqual(frappe.db.get_value("SD YRP Cutting Marker", cls.cutting_marker, "docstatus"), 2)
		self.assertTrue(frappe.db.exists("SD YRP Cutting Plan", {"lot": self.lot, "docstatus": 1}))
		self.assertAlmostEqual(flt(self.deliverable().stock_update), 0)
		self.assertAlmostEqual(self.stock_of(self.fabric.item_variant), 20)

	def test_cancel_blocked_after_panels_moved(self):
		cls = self.laysheet(self.make_entry(panels=["Front"]))
		grn = frappe.get_doc("YRP Goods Received Note", cls.goods_received_note)
		frappe.set_user("Administrator")
		other_lot = frappe.get_all("SD YRP Lot", filters={"name": ["!=", self.lot]}, pluck="name", limit=1)[0]
		transfer = frappe.get_doc(
			{
				"doctype": "SD YRP Lot Transfer",
				"items": [
					{
						"item": grn.items[0].item_variant,
						"from_lot": self.lot,
						"to_lot": other_lot,
						"warehouse": self.fixture.warehouse,
						"received_type": grn.items[0].received_type,
						"qty": 1,
						"uom": grn.items[0].uom,
					}
				],
			}
		).insert()
		transfer.submit()
		frappe.set_user(USER)
		payload = lot_workspace.get_simple_lot(self.lot)
		self.assertFalse(payload["entries"][0]["can_cancel"])
		with self.assertRaisesRegex(frappe.ValidationError, "Front"):
			entry.cancel_simple_entry(cls.name)

	def test_lot_stock_matches_ledger(self):
		rows = lot_workspace.get_lot_stock(self.lot, self.fixture.warehouse)
		ledger = frappe.db.sql(
			"""SELECT SUM(qty) FROM `tabYRP Stock Ledger Entry`
			WHERE lot = %s AND warehouse = %s AND item = %s AND is_cancelled = 0""",
			(self.lot, self.fixture.warehouse, self.fabric.item_variant),
		)[0][0]
		self.assertAlmostEqual(
			sum(row.qty for row in rows if row.item == self.fabric.item_variant), flt(ledger)
		)

	def test_make_lot_transfer_moves_only_qty_and_submits(self):
		to_lot = frappe.get_all("SD YRP Lot", filters={"name": ["!=", self.lot]}, pluck="name", limit=1)[0]
		source = next(
			row
			for row in lot_workspace.get_simple_lot(self.lot)["transfer_rows"]
			if row["item"] == self.fabric.item_variant
		)
		tampered = {**source, "item": "Not A Fabric", "qty": 1}
		moved = {**source, "warehouse": "Elsewhere", "qty": 1}
		result = lot_transfer.make_lot_transfer(
			self.lot, to_lot, json.dumps([{**source, "qty": 5}, tampered, moved])
		)
		doc = frappe.get_doc("SD YRP Lot Transfer", result["name"])
		self.assertEqual(doc.docstatus, 1)
		self.assertEqual(
			[(row.item, row.warehouse, row.qty) for row in doc.items],
			[(source["item"], source["warehouse"], 5)],
		)
		self.assertAlmostEqual(self.stock_of(self.fabric.item_variant), 15)

	def test_close_after_lot_transfer_balances_wo(self):
		self.make_entry(fabric=self.fabric_used(3))
		to_lot = frappe.get_all("SD YRP Lot", filters={"name": ["!=", self.lot]}, pluck="name", limit=1)[0]
		lot_transfer.make_lot_transfer(
			self.lot,
			to_lot,
			json.dumps(
				[
					{
						"item": self.fabric.item_variant,
						"warehouse": self.fixture.warehouse,
						"received_type": self.fabric.received_type,
						"qty": 5,
					}
				]
			),
		)
		pending = flt(self.deliverable().pending_quantity)
		frappe.set_user("Administrator")
		result = close.close_simple_cutting(
			self.work_order, json.dumps([{"deliverable_row": self.fabric.deliverable_row, "used": 15}])
		)
		row = self.deliverable()
		self.assertEqual(result["status"], "Close")
		self.assertAlmostEqual(flt(row.stock_update), 15)
		self.assertAlmostEqual(flt(row.pending_quantity), pending + 5)
		self.assertAlmostEqual(self.stock_of(self.fabric.item_variant), 0)
		self.assertEqual(frappe.db.get_value("YRP Work Order", self.work_order, "open_status"), "Close")

	def test_close_with_leftover_kept_in_lot(self):
		self.make_entry(fabric=self.fabric_used(3))
		frappe.set_user("Administrator")
		close.close_simple_cutting(
			self.work_order, json.dumps([{"deliverable_row": self.fabric.deliverable_row, "used": 15}])
		)
		self.assertAlmostEqual(flt(self.deliverable().stock_update), 15)
		self.assertAlmostEqual(self.stock_of(self.fabric.item_variant), 5)
		self.assertEqual(frappe.db.get_value("YRP Work Order", self.work_order, "open_status"), "Close")

	def test_summary_delivered_unchanged_after_close(self):
		self.make_entry(fabric=self.fabric_used(3))
		frappe.set_user("Administrator")
		result = close.close_simple_cutting(
			self.work_order, json.dumps([{"deliverable_row": self.fabric.deliverable_row, "used": 15}])
		)
		group = next(row for row in result["lot"]["summary"]["groups"] if row["title"] == "Main fabric")
		self.assertAlmostEqual(group["rows"][0]["totals"]["delivered"], 20)
		self.assertAlmostEqual(group["rows"][0]["totals"]["used"], 15)

	def test_work_order_list_includes_stitching_work_order(self):
		names = [row["name"] for row in lot_workspace.get_simple_work_orders()["work_orders"]]
		self.assertIn(self.work_order, names)
		self.assertIn(self.fixture.stitching_work_order, names)

	def test_work_order_list_returns_user_units_for_new_work_order(self):
		units = [row["name"] for row in lot_workspace.get_simple_work_orders()["suppliers"]]
		self.assertIn(frappe.db.get_value("YRP Work Order", self.work_order, "supplier"), units)

	def test_close_used_below_entries_rejected(self):
		self.make_entry(fabric=self.fabric_used(3))
		with self.assertRaisesRegex(frappe.ValidationError, "below"):
			close.close_simple_cutting(
				self.work_order, json.dumps([{"deliverable_row": self.fabric.deliverable_row, "used": 2}])
			)

	def test_non_manager_close_files_a_close_request(self):
		self.make_entry(fabric=self.fabric_used(3))
		result = close.close_simple_cutting(
			self.work_order, json.dumps([{"deliverable_row": self.fabric.deliverable_row, "used": 15}])
		)
		self.assertEqual(result["status"], "Close Request")
		self.assertAlmostEqual(flt(self.deliverable().stock_update), 3)

	def test_report_location_filter_separates_units(self):
		from essdee_yrp.cutting.reports import get_cut_sheet_report

		self.make_entry()
		frappe.set_user("Administrator")
		self.assertIn(self.lot, frappe.as_json(get_cut_sheet_report(nowdate(), "Kunnathur Cutting")))
		self.assertNotIn(self.lot, frappe.as_json(get_cut_sheet_report(nowdate(), "Chengapalli Cutting")))

	def test_multiccr_location_filter_separates_units(self):
		from essdee_yrp.cutting.reports import get_multiccr

		self.make_entry()
		frappe.set_user("Administrator")
		lots = json.dumps([self.lot])
		self.assertEqual(get_multiccr(lot_list=lots, location="Kunnathur Cutting")["output_lots"], [self.lot])
		self.assertEqual(get_multiccr(lot_list=lots, location="Chengapalli Cutting")["output_lots"], [])
		self.assertEqual(get_multiccr(lot_list=lots)["output_lots"], [self.lot])

	def test_daily_production_shows_planned_to_unit_user(self):
		from essdee_yrp.cutting.reports import build_daily_production_report
		from essdee_yrp.mrp_role_permissions import ensure_mrp_role_permissions

		frappe.set_user("Administrator")
		ensure_mrp_role_permissions()
		frappe.set_user(USER)
		self.make_entry()
		report = build_daily_production_report(
			{"date": nowdate(), "location": "Kunnathur Cutting", "lots": [self.lot]}
		)
		self.assertTrue(report["report_data"])
		self.assertTrue(all(row["total_planned_sum"] > 0 for row in report["report_data"]))

	def test_user_without_role_rejected(self):
		frappe.set_user("Administrator")
		frappe.get_doc("User", USER).remove_roles("Simple Cutting User")
		frappe.set_user(USER)
		with self.assertRaises(frappe.PermissionError):
			self.make_entry()
		with self.assertRaises(frappe.PermissionError):
			lot_workspace.get_simple_lot(self.lot)

	def test_role_opens_every_unit_without_supplier_binding(self):
		frappe.set_user("Administrator")
		other = ensure_simple_cutting_user("simplecut.test.chengapalli@essdee.test")
		frappe.db.delete("SD YRP Supplier User", {"user": other})
		frappe.set_user(other)
		self.make_entry()
		self.assertTrue(lot_workspace.get_simple_lot(self.lot)["work_orders"])
		units = [row["name"] for row in lot_workspace.get_simple_work_orders()["suppliers"]]
		self.assertTrue({KUNNATHUR, CHENGAPALLI} <= set(units))

	def stock_of(self, item):
		rows = lot_workspace.get_lot_stock(self.lot, self.fixture.warehouse)
		return sum(row.qty for row in rows if row.item == item)


class TestSimpleCuttingAddLot(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		ensure_cutting_units()
		ensure_simple_cutting_user(USER)
		self.lot = make_lot()
		process = frappe.get_cached_value(
			"YRP Item Production Detail", self.lot.production_detail, "cutting_process"
		)
		make_process_cost(self.lot, process, KUNNATHUR)
		frappe.set_user(USER)

	def tearDown(self):
		frappe.set_user("Administrator")

	def addable(self):
		return [row["name"] for row in add_lot.search_addable_lots(self.lot.name)]

	def test_create_lot_work_order_submits_full_quantity_and_lists_lot(self):
		self.assertEqual(self.addable(), [self.lot.name])
		result = add_lot.create_lot_work_order(self.lot.name, KUNNATHUR)
		work_order = frappe.get_doc("YRP Work Order", result["work_order"])
		self.assertEqual(
			(work_order.docstatus, work_order.supplier, work_order.lot), (1, KUNNATHUR, self.lot.name)
		)
		self.assertEqual(work_order.delivery_location, KUNNATHUR)
		ordered = sum(flt(row.quantity) for row in self.lot.lot_order_details)
		self.assertEqual(flt(work_order.planned_quantity), ordered)
		self.assertTrue(work_order.deliverables and work_order.receivables)
		self.assertIn(
			self.lot.name, [row["lot"] for row in lot_workspace.get_simple_lots(self.lot.name)["lots"]]
		)
		self.assertEqual(self.addable(), [])

	def test_second_create_blocked_at_any_unit(self):
		work_order = add_lot.create_lot_work_order(self.lot.name, KUNNATHUR)["work_order"]
		message = f"Lot {self.lot.name} already has cutting Work Order {work_order} at {KUNNATHUR}."
		for supplier in (KUNNATHUR, CHENGAPALLI):
			with self.assertRaisesRegex(frappe.ValidationError, message):
				add_lot.create_lot_work_order(self.lot.name, supplier)
		self.assertEqual(frappe.db.count("YRP Work Order", {"lot": self.lot.name, "docstatus": ["<", 2]}), 1)

	def test_work_order_form_blocks_second_cutting_work_order_at_simple_unit(self):
		work_order = add_lot.create_lot_work_order(self.lot.name, KUNNATHUR)["work_order"]
		process = frappe.get_cached_value(
			"YRP Item Production Detail", self.lot.production_detail, "cutting_process"
		)
		header = frappe._dict(process_name=process, supplier=CHENGAPALLI, source_location=CHENGAPALLI)
		row = frappe._dict(
			lot=self.lot.name, item=self.lot.item, production_detail=self.lot.production_detail
		)
		with self.assertRaisesRegex(frappe.ValidationError, f"already has cutting Work Order {work_order}"):
			new_work_order(header, row).insert()

	def test_create_rejects_non_simple_unit(self):
		with self.assertRaisesRegex(frappe.ValidationError, "is not a Simple Cutting unit"):
			add_lot.create_lot_work_order(self.lot.name, "Mahavin Exports")


class TestSimpleCuttingBypassesKeepTiruppur(IntegrationTestCase):
	def test_non_simple_plan_keeps_all_validations(self):
		from essdee_yrp.cutting import parent_adapter
		from essdee_yrp.essdee_yrp.doctype.sd_yrp_cutting_laysheet import sd_yrp_cutting_laysheet as cls
		from essdee_yrp.essdee_yrp.doctype.sd_yrp_cutting_marker import sd_yrp_cutting_marker as cm

		for is_simple, allowed in ((0, False), (1, True)):
			plan = frappe._dict(docstatus=1, cp_status="Planned", is_simple_cutting=is_simple)
			self.assertEqual(cm._web_parent_can_start(plan, "cutting_plan"), allowed)
			self.assertEqual(cls._web_parent_accepts_laysheet(plan, "cutting_plan"), allowed)
			with patch.object(parent_adapter.frappe, "get_value", return_value=("Planned", 1, is_simple)):
				if allowed:
					parent_adapter.validate_parent_status("SD YRP Cutting Plan", "CP")
				else:
					self.assertRaises(
						frappe.ValidationError,
						parent_adapter.validate_parent_status,
						"SD YRP Cutting Plan",
						"CP",
					)

		marker = frappe.new_doc("SD YRP Cutting Marker")
		marker.update(
			{"is_simple_cutting": 0, "is_manual_entry": 1, "version": "V3", "calculated_parts": "Front"}
		)
		self.assertRaisesRegex(frappe.ValidationError, "Length and Width", marker.before_submit)
		marker.is_simple_cutting = 1
		marker.before_submit()

		grn = frappe._dict(cutting_laysheet=None)
		from essdee_yrp.overrides.goods_received_note import _is_simple_cutting_without_fabric

		self.assertFalse(_is_simple_cutting_without_fabric(grn))
