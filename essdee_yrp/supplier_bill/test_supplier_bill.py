import io
from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase

from essdee_yrp.supplier_bill import extraction, grns

READER = "essdee_yrp.supplier_bill.grns.read_supplier_bill"


def _pdf_bytes(pages=2):
	import fitz

	document = fitz.open()
	for number in range(pages):
		document.new_page().insert_text((72, 72), f"Goods Received Note YRP-GRN-2026-0000{number}")
	return document.tobytes()


def _jpeg_bytes():
	from PIL import Image

	buffer = io.BytesIO()
	Image.new("RGB", (40, 30), "white").save(buffer, format="JPEG")
	return buffer.getvalue()


def _eligible_grn():
	billed = set(frappe.get_all("YRP Purchase Invoice GRN", pluck="grn", limit_page_length=0))
	for row in frappe.get_all(
		"YRP Goods Received Note",
		filters={"docstatus": 1, "purchase_invoice_name": ["is", "not set"], "supplier": ["is", "set"]},
		fields=["name", "supplier", "against"],
		order_by="creation desc",
		limit_page_length=200,
	):
		if row.name not in billed:
			return row
	return None


def _bill_tracking(supplier, file_url=None):
	bill = frappe.get_doc(
		{
			"doctype": "YRP Bill Tracking",
			"supplier": supplier,
			"bill_no": frappe.generate_hash(length=8),
			"bill_date": frappe.utils.today(),
			"received_date": frappe.utils.today(),
			"invoice_value": 100,
			"received_via": frappe.get_all("YRP Bill Tracking Received Via", pluck="name", limit=1)[0],
		}
	)
	bill.insert(ignore_permissions=True)
	if file_url:
		bill.db_set("sd_yrp_supplier_bill", file_url)
	return bill


class TestGrnNumberNormalisation(IntegrationTestCase):
	def test_pads_and_uppercases_yrp_grn_numbers(self):
		self.assertEqual(grns.normalize_grn_number("yrp-grn-2026-1363"), "YRP-GRN-2026-01363")

	def test_joins_numbers_split_by_spaces_or_lines(self):
		self.assertEqual(grns.normalize_grn_number("YRP GRN 2026\n01363"), "YRP-GRN-2026-01363")

	def test_keeps_amendment_suffix(self):
		self.assertEqual(grns.normalize_grn_number("YRP-GRN-2026-00679-1"), "YRP-GRN-2026-00679-1")

	def test_reads_legacy_grn_numbers(self):
		self.assertEqual(grns.normalize_grn_number("GRN-2627-7397"), "GRN-2627-07397")

	def test_rejects_other_document_numbers(self):
		for text in ("DC-2627-05862", "YRP-PO-2026-00147", "WO-2627-01585", "1708", ""):
			self.assertIsNone(grns.normalize_grn_number(text), text)


class TestBillPages(IntegrationTestCase):
	def test_renders_each_pdf_page_as_an_image_part(self):
		parts = extraction.get_page_parts(_pdf_bytes(2), "bill.pdf")
		self.assertEqual(len(parts), 2)
		self.assertTrue(parts[0]["image_url"]["url"].startswith("data:image/jpeg;base64,"))

	def test_keeps_an_image_as_one_part(self):
		parts = extraction.get_page_parts(_jpeg_bytes(), "bill.jpeg")
		self.assertEqual(len(parts), 1)

	def test_instruction_file_names_the_lr_model_and_a_prompt(self):
		instructions = extraction.load_instructions()
		self.assertEqual(instructions["ai_model"], "Gemini 3.1 Lite")
		self.assertIn("YRP-GRN", instructions["prompt"])

	def test_reads_model_json_into_references(self):
		reply = {
			"data": {"supplier_name": "ABC", "supplier_gstin": "33abc", "grn_numbers": ["YRP-GRN-2026-1"]}
		}
		with patch.object(extraction, "call_model", return_value=reply) as call:
			result = extraction.read_bill_content(_jpeg_bytes(), "bill.jpeg")
		self.assertEqual(result["grn_numbers"], ["YRP-GRN-2026-1"])
		self.assertEqual(result["supplier_gstin"], "33ABC")
		self.assertEqual(call.call_args.args[0], "Gemini 3.1 Lite")
		purposes = frappe.get_meta("I2A LLM Call").get_field("purpose").options.split("\n")
		self.assertIn(call.call_args.kwargs["purpose"], purposes)


class TestSupplierBillGrns(IntegrationTestCase):
	def setUp(self):
		self.grn = _eligible_grn()
		if not self.grn:
			self.skipTest("No unbilled submitted GRN on this site.")
		frappe.set_user("Administrator")

	def test_selects_eligible_grns_read_from_the_bill(self):
		bill = _bill_tracking(self.grn.supplier, "/private/files/bill.pdf")
		short = self.grn.name.lower()
		reply = {"supplier_gstin": "", "grn_numbers": [short, "YRP-GRN-2099-99999"]}
		with patch(READER, return_value=reply):
			result = grns.get_supplier_bill_grns(bill.name)
		self.assertEqual(result["grns"], [self.grn.name])
		self.assertEqual(result["against"], self.grn.against)
		self.assertEqual(result["supplier"], self.grn.supplier)
		self.assertEqual([row["grn"] for row in result["unmatched"]], ["YRP-GRN-2099-99999"])

	def test_matches_a_number_read_without_its_yrp_prefix(self):
		if not self.grn.name.startswith("YRP-"):
			self.skipTest("Needs a YRP-GRN numbered GRN.")
		bill = _bill_tracking(self.grn.supplier, "/private/files/bill.pdf")
		with patch(READER, return_value={"grn_numbers": [self.grn.name.removeprefix("YRP-")]}):
			result = grns.get_supplier_bill_grns(bill.name)
		self.assertEqual(result["grns"], [self.grn.name])

	def test_does_not_select_a_grn_billed_on_another_invoice(self):
		bill = _bill_tracking(self.grn.supplier, "/private/files/bill.pdf")
		frappe.db.set_value(
			"YRP Goods Received Note", self.grn.name, "purchase_invoice_name", "YRP-MPI-OTHER"
		)
		with patch(READER, return_value={"grn_numbers": [self.grn.name]}):
			result = grns.get_supplier_bill_grns(bill.name)
		self.assertEqual(result["grns"], [])
		self.assertEqual(result["unmatched"][0]["grn"], self.grn.name)
		self.assertIn("billed", result["unmatched"][0]["reason"])

	def test_requires_an_uploaded_supplier_bill(self):
		bill = _bill_tracking(self.grn.supplier)
		with self.assertRaises(frappe.ValidationError):
			grns.get_supplier_bill_grns(bill.name)

	def test_set_supplier_bill_on_a_submitted_bill(self):
		bill = _bill_tracking(self.grn.supplier)
		bill.submit()
		grns.set_supplier_bill(bill.name, "/private/files/new-bill.pdf")
		self.assertEqual(
			frappe.db.get_value("YRP Bill Tracking", bill.name, "sd_yrp_supplier_bill"),
			"/private/files/new-bill.pdf",
		)


class TestEditorFlag(IntegrationTestCase):
	def test_editor_reports_an_uploaded_supplier_bill(self):
		grn = _eligible_grn()
		if not grn:
			self.skipTest("No unbilled submitted GRN on this site.")
		from essdee_yrp.accounts.purchase_invoice_editor import get_purchase_invoice_editor

		bill = _bill_tracking(grn.supplier, "/private/files/bill.pdf")
		bill.submit()
		payload = get_purchase_invoice_editor(bill_tracking=bill.name)
		self.assertTrue(payload["has_supplier_bill"])
