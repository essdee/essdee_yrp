import frappe
from frappe.tests.utils import FrappeTestCase
from yrp.yrp.doctype.yrp_goods_received_note.test_purchase_order_grn import (
	_default_received_type,
	_purchase_order,
	_purchase_order_grn,
	_supplier,
	_warehouse,
)


class TestGRNSupplierDocumentNo(FrappeTestCase):
	"""A GRN from an external Supplier needs a Supplier Document No only to submit."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		_default_received_type()

	def draft_grn(self, supplier=None):
		warehouse = _warehouse(f"_T_SupDoc_{frappe.generate_hash(length=6)}")
		purchase_order = _purchase_order(qty=5, warehouse=warehouse, supplier=supplier)
		grn = _purchase_order_grn(purchase_order, qty=2)
		grn.supplier_document_no = None
		grn.save(ignore_permissions=True)
		return grn

	def test_draft_saves_without_supplier_document_no(self):
		grn = self.draft_grn()
		self.assertEqual(grn.docstatus, 0)
		self.assertFalse(grn.supplier_document_no)

	def test_submit_blocked_without_supplier_document_no(self):
		grn = self.draft_grn()
		grn.supplier_document_no = "  "
		with self.assertRaisesRegex(frappe.ValidationError, "Supplier Document No is mandatory"):
			grn.submit()

	def test_submit_works_with_supplier_document_no(self):
		grn = self.draft_grn()
		grn.supplier_document_no = "SUP-DC-1"
		grn.submit()
		self.assertEqual(grn.docstatus, 1)

	def test_company_location_submits_without_supplier_document_no(self):
		supplier = _supplier(f"_Test SupDoc Location {frappe.generate_hash(length=6)}")
		frappe.db.set_value("Supplier", supplier, "is_company_location", 1)
		grn = self.draft_grn(supplier=supplier)
		grn.submit()
		self.assertEqual(grn.docstatus, 1)
