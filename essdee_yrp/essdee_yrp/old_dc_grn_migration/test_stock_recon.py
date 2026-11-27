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
