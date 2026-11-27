import unittest
from datetime import datetime
from types import SimpleNamespace

from frappe import _dict

from essdee_yrp.essdee_yrp.old_dc_grn_migration.documents import get_source_limit
from essdee_yrp.essdee_yrp.old_dc_grn_migration.lot_migrator import LotMigrator
from essdee_yrp.essdee_yrp.old_dc_grn_migration.stock_recon import (
	STOCK_RECON_LOTS,
	StockReconError,
	build_recon_buckets,
	get_receipt_posting,
)

RECON, DC = "YRP Stock Reconciliation", "YRP Delivery Challan"


def sle(item, voucher_type, qty, when):
	return _dict(item=item, voucher_type=voucher_type, qty=qty, posting_datetime=when)


class TestStockRecon(unittest.TestCase):
	def test_bucket_is_the_first_reconciliation_and_the_first_outflow_after_it(self):
		buckets = build_recon_buckets(
			[
				sle("Navy-16", DC, -5, "2026-10-20 10:00:00"),
				sle("Navy-16", RECON, 57, "2026-11-03 10:07:03.5"),
				sle("Navy-16", DC, -57, "2026-11-03 10:14:04"),
				sle("Navy-16", RECON, 10, "2026-11-20 09:00:00"),
				sle("Navy-17", RECON, 37.5, "2026-11-03 10:07:03"),
				sle("Grey-16", DC, -3, "2026-11-04 10:00:00"),
			]
		)
		self.assertEqual(
			buckets,
			{
				"Navy-16": (datetime(2026, 11, 3, 10, 7, 3, 500000), datetime(2026, 11, 3, 10, 14, 4)),
				"Navy-17": (datetime(2026, 11, 3, 10, 7, 3), None),
			},
		)

	def test_receipt_is_posted_after_the_latest_reconciliation_of_its_items_before_cutting(self):
		buckets = {
			"A": (datetime(2026, 10, 30, 11, 0, 0, 900000), datetime(2026, 10, 30, 12, 0)),
			"B": (datetime(2026, 11, 2, 9, 30, 15), datetime(2026, 11, 2, 10, 0)),
		}
		self.assertEqual(get_receipt_posting(buckets, {"B"}, "2026-10-30", 2), ("2026-11-02", "09:30:17", ""))
		date, time, note = get_receipt_posting(buckets, {"A", "B"}, "2026-10-21", 4)
		self.assertEqual((date, time), ("2026-11-02", "09:30:19"))
		self.assertIn("after stock was first taken on 30-10-2026 12:00", note)

	def test_receipt_dated_after_the_reconciliation_keeps_its_old_date(self):
		buckets = {"A": (datetime(2026, 10, 27, 13, 4, 43), datetime(2026, 10, 31, 18, 15))}
		self.assertEqual(get_receipt_posting(buckets, {"A"}, "2026-10-27", 2)[:2], ("2026-10-27", "23:00:00"))

	def test_receipt_of_an_item_yrp_never_reconciled_fails(self):
		with self.assertRaises(StockReconError) as error:
			get_receipt_posting({"A": (datetime(2026, 11, 3), None)}, {"A", "Maroon-26"}, "2026-10-10", 2)
		self.assertIn("Maroon-26", str(error.exception))

	def test_only_the_last_process_of_a_reconciled_lot_receives_into_its_warehouse(self):
		migrator = LotMigrator.__new__(LotMigrator)
		migrator.recon_warehouse = STOCK_RECON_LOTS["F0926-47"]
		migrator.plan = SimpleNamespace(
			get_stages=lambda cloth: ["Knitting", "Dyeing", "Roll Printing", "Steaming"]
		)
		self.assertEqual(
			migrator.get_receipt_warehouse(SimpleNamespace(process="Steaming", cloth="C")), "S-0163"
		)
		self.assertEqual(
			migrator.get_receipt_warehouse(SimpleNamespace(process="Dyeing", cloth="C")), "S-0005"
		)
		migrator.recon_warehouse = None
		self.assertEqual(
			migrator.get_receipt_warehouse(SimpleNamespace(process="Steaming", cloth="C")), "S-0005"
		)

	def test_source_limit_is_the_grn_row_stock_not_what_earlier_rows_left(self):
		row = {"source_available": 20.28, "source_stock_available": 101.4, "source_stock_per_output": 1.0}
		self.assertEqual(get_source_limit(row), 101.4)
		self.assertEqual(get_source_limit({**row, "source_stock_per_output": 1.0008}), 101.318)
		self.assertEqual(get_source_limit({"source_available": 75.1}), 75.1)


class TestDialessReference(unittest.TestCase):
	def test_dialess_dc_splits_by_its_configured_reference_document_for_that_lot_only(self):
		from essdee_yrp.essdee_yrp.old_dc_grn_migration.plan import Document, Line, LotPlanner

		dyeing = Document(
			"DC",
			1,
			"DC-2526-10508",
			"2026-09-26",
			"Dyeing",
			"S",
			(),
			[Line("MG", "18", 1, 70), Line("MG", "19", 1, 30)],
		)
		own = Document(
			"GRN", 2, "GRN-2526-10695", "2026-10-26", "Steaming", "S", (3,), [Line("MG", "18", 1, 50)]
		)
		steaming = Document(
			"DC", 3, "DC-2526-11127", "2026-10-26", "Steaming", "S", (), [Line("MG", "0", 2, 50)]
		)
		planner = LotPlanner("F0926-46", None)
		self.assertEqual(planner.get_reference_lines(steaming, [dyeing, own, steaming]), dyeing.lines)
		planner.lot = "F0926-47"
		self.assertEqual(planner.get_reference_lines(steaming, [dyeing, own, steaming]), own.lines)

	def test_colourless_garment_ipd_maps_every_colour_to_its_single_cloth(self):
		from essdee_yrp.essdee_yrp.old_dc_grn_migration.plan import LotMappings, LotPlanner, PlanError

		mappings = LotMappings({"BLACK": "Black"}, {}, "Greige", {}, {"": ["30's VL Dyed Fabric"]})
		self.assertEqual(LotPlanner("F0826-44", mappings).get_cloth("BLACK", "Black"), "30's VL Dyed Fabric")
		two = LotMappings({}, {}, "Greige", {}, {"": ["30's VL Dyed Fabric", "Lycra Rib"]})
		with self.assertRaises(PlanError):
			LotPlanner("F0826-43", two).get_cloth("GREY FABRIC", "Greige")


class TestLotTransferAnchor(unittest.TestCase):
	def test_lot_transfer_in_is_the_anchor_and_its_outflow_from_the_sub_lot_is_not(self):
		from essdee_yrp.essdee_yrp.old_dc_grn_migration.stock_recon import LOT_TRANSFER

		buckets = build_recon_buckets(
			[
				sle("Navy-24", RECON, 0, "2026-10-12 14:59:46"),
				sle("Black-24", LOT_TRANSFER, -293.84, "2026-10-20 16:36:38"),
				sle("Navy-24", LOT_TRANSFER, 270.67, "2026-10-20 16:36:38"),
				sle("Navy-24", DC, -270.67, "2026-10-20 16:37:16"),
			],
			LOT_TRANSFER,
		)
		self.assertEqual(
			buckets, {"Navy-24": (datetime(2026, 10, 20, 16, 36, 38), datetime(2026, 10, 20, 16, 37, 16))}
		)

	def test_lot_transfer_lot_receives_into_its_warehouse_with_its_own_issue_tag(self):
		from essdee_yrp.essdee_yrp.old_dc_grn_migration.stock_recon import get_issue_tag, get_recon_warehouse

		self.assertEqual(get_recon_warehouse("F0826-36"), "S-0163")
		self.assertEqual(get_recon_warehouse("F0926-47"), "S-0163")
		self.assertIsNone(get_recon_warehouse("F0826-37"))
		self.assertTrue(get_issue_tag("GRN-2526-10269", "F0826-36").endswith("(lot transfer issue)"))
		self.assertTrue(get_issue_tag("GRN-1", "F0926-47").endswith("(stock reconciliation issue)"))


class TestReusedKnittingDates(unittest.TestCase):
	def test_reused_knitting_wo_posts_no_earlier_than_its_yrp_dc(self):
		from unittest.mock import patch

		from essdee_yrp.essdee_yrp.old_dc_grn_migration import lot_migrator

		migrator = LotMigrator.__new__(LotMigrator)
		migrator.plan = SimpleNamespace(lot="F0826-37")
		migrator.notes = []
		migrator.work_orders = {("PG-2526-1271", "C"): "YRP-WO-2026-00060"}
		migrator.reused = {"YRP-WO-2026-00060"}
		migrator.delivery_challans = {("PG-2526-1271", "C"): "DC-2026-00166"}
		plan = SimpleNamespace(dc=SimpleNamespace(number="PG-2526-1271", date="2026-09-04"), cloth="C")
		with (
			patch.object(lot_migrator.frappe, "get_doc", return_value=SimpleNamespace(deliverables=[])),
			patch.object(lot_migrator.frappe, "db", SimpleNamespace(get_value=lambda *args: "2026-10-03")),
			patch.object(lot_migrator.yarn, "get_stock_ready_date", return_value="2026-09-11"),
		):
			dates = migrator.get_yarn_ready_dates([plan])
		self.assertEqual(dates, {("PG-2526-1271", "C"): "2026-10-03"})
		self.assertIn("YRP-WO-2026-00060", migrator.notes[0])
