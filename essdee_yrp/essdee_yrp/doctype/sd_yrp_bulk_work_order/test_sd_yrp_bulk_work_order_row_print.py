import frappe
from frappe.tests import IntegrationTestCase

from essdee_yrp.essdee_yrp.doctype.sd_yrp_bulk_work_order.test_sd_yrp_bulk_work_order import (
	GARMENT_LOTS,
	garment_header,
	make_bulk,
)

PRINT_FORMATS = ("Essdee Bulk WO Deliverables", "Essdee Bulk WO Receivables")


class TestSDYRPBulkWorkOrderRowPrint(IntegrationTestCase):
	"""A `row` print request renders one lot of the bulk preview."""

	def setUp(self):
		if any(not frappe.db.exists("SD YRP Lot", lot) for lot in GARMENT_LOTS):
			self.skipTest("Local migration data is unavailable")
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.form_dict.pop("row", None)
		frappe.db.rollback()

	def test_row_print_renders_only_that_lot(self):
		bulk = make_bulk(garment_header(), [(lot, None) for lot in GARMENT_LOTS])
		for print_format in PRINT_FORMATS:
			self.assertEqual(lot_headers(bulk, print_format), 2)
			frappe.form_dict.row = bulk.lots[1].name
			output = frappe.get_print(bulk.doctype, bulk.name, print_format=print_format)
			frappe.form_dict.pop("row")
			self.assertEqual(output.count("Preview before submit"), 1)
			self.assertIn(f"Lot {GARMENT_LOTS[1]}", output)
			self.assertNotIn(f"Lot {GARMENT_LOTS[0]}", output)

	def test_unknown_row_fails(self):
		bulk = make_bulk(garment_header(), [(GARMENT_LOTS[0], None)])
		frappe.form_dict.row = "missing-row"
		with self.assertRaises(frappe.ValidationError):
			frappe.get_print(bulk.doctype, bulk.name, print_format=PRINT_FORMATS[0])


def lot_headers(bulk, print_format):
	return frappe.get_print(bulk.doctype, bulk.name, print_format=print_format).count("Preview before submit")
