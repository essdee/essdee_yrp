import frappe
from frappe.tests import IntegrationTestCase
from frappe.utils import flt

from essdee_yrp.print_helpers import (
	WORK_ORDER_CHALLAN_TABLES,
	get_work_order_challan_items,
	prepare_print_document,
)

FORMATS = {
	"deliverables": "Essdee Work Order Deliverables",
	"receivables": "Essdee Work Order Receivables",
}


def printed_total(groups):
	return sum(
		flt(detail.get("delivered_quantity"))
		for group in groups
		for item in group.get("items") or []
		for detail in (item.get("values") or {}).values()
	)


def submitted_correction_qty(work_order, table):
	return flt(
		frappe.db.sql(
			f"""select sum(r.qty) from `tabYRP Work Order Correction` c
			join `tab{WORK_ORDER_CHALLAN_TABLES[table]}` r on r.parent = c.name
				and r.parenttype = 'YRP Work Order Correction' and r.parentfield = %s
			where c.work_order = %s and c.docstatus = 1""",
			(table, work_order),
		)[0][0]
	)


class TestWorkOrderChallanPrint(IntegrationTestCase):
	def work_order(self):
		name = frappe.db.sql(
			"""select wo.name from `tabYRP Work Order` wo
			where wo.docstatus = 1
				and exists (select 1 from `tabYRP Work Order Deliverables` d where d.parent = wo.name)
				and exists (select 1 from `tabYRP Work Order Receivables` r where r.parent = wo.name)
			order by wo.modified desc limit 1"""
		)
		if not name:
			self.skipTest("Needs a submitted Work Order with deliverables and receivables")
		doc = frappe.get_doc("YRP Work Order", name[0][0])
		prepare_print_document(doc)
		return doc

	def test_items_keep_every_row_quantity(self):
		doc = self.work_order()
		for table in FORMATS:
			with self.subTest(table=table):
				expected = sum(flt(row.qty) for row in doc.get(table)) + submitted_correction_qty(
					doc.name, table
				)
				self.assertAlmostEqual(printed_total(get_work_order_challan_items(doc, table)), expected, 3)

	def test_unknown_table_fails(self):
		with self.assertRaises(frappe.ValidationError):
			get_work_order_challan_items(frappe._dict(), "work_order_calculated_items")

	def test_formats_print_the_dc_header(self):
		doc = self.work_order()
		for table, print_format in FORMATS.items():
			with self.subTest(print_format=print_format):
				html = frappe.get_print("YRP Work Order", doc.name, print_format, no_letterhead=1)
				self.assertIn("Particulars", html)
				self.assertIn(doc.supplier_name or doc.supplier, html)
				self.assertIn(doc.delivery_location_name or doc.delivery_location, html)
				self.assertIn("Receivables" if table == "receivables" else "Deliverables", html)

	def corrected_work_order(self):
		name = frappe.db.get_value("YRP Work Order Correction", {"docstatus": 1}, "work_order")
		if not name:
			self.skipTest("Needs a submitted YRP Work Order Correction")
		doc = frappe.get_doc("YRP Work Order", name)
		prepare_print_document(doc)
		return doc

	def test_submitted_correction_rows_join_the_work_order_table(self):
		doc = self.corrected_work_order()
		for table in FORMATS:
			with self.subTest(table=table):
				expected = sum(flt(row.qty) for row in doc.get(table)) + submitted_correction_qty(
					doc.name, table
				)
				self.assertAlmostEqual(printed_total(get_work_order_challan_items(doc, table)), expected, 3)

	def test_cancelled_correction_rows_are_not_printed(self):
		cancelled = frappe.db.get_value("YRP Work Order Correction", {"docstatus": 2}, "work_order")
		if not cancelled:
			self.skipTest("Needs a cancelled YRP Work Order Correction")
		doc = frappe.get_doc("YRP Work Order", cancelled)
		for table in FORMATS:
			expected = sum(flt(row.qty) for row in doc.get(table)) + submitted_correction_qty(doc.name, table)
			self.assertAlmostEqual(printed_total(get_work_order_challan_items(doc, table)), expected, 3)

	def test_correction_rows_print_without_a_separate_section(self):
		doc = self.corrected_work_order()
		for print_format in FORMATS.values():
			html = frappe.get_print("YRP Work Order", doc.name, print_format, no_letterhead=1)
			self.assertNotIn("Work Order Corrections", html)
			self.assertEqual(html.count("Particulars"), 1)

	def work_order_without_production_detail(self):
		name = frappe.db.sql(
			"""select wo.name from `tabYRP Work Order` wo
			where ifnull(wo.production_detail, '') = ''
				and not exists (select 1 from `tabYRP Work Order Calculated Item` c where c.parent = wo.name)
				and exists (select 1 from `tabYRP Work Order Receivables` r where r.parent = wo.name and r.qty > 0)
			order by wo.modified desc limit 1"""
		)
		if not name:
			self.skipTest("Needs a Work Order with receivables and no production detail")
		return name[0][0]

	def test_work_order_without_production_detail_serialises_after_print_prepare(self):
		doc = frappe.get_doc("YRP Work Order", self.work_order_without_production_detail())
		prepare_print_document(doc)
		rows = doc.as_dict()["work_order_calculated_items"]
		self.assertTrue(rows)
		self.assertEqual(rows[0]["parent"], doc.name)

	def test_work_order_without_production_detail_prints_with_letter_head(self):
		name = self.work_order_without_production_detail()
		letter_head = frappe.db.get_value("Letter Head", {"is_default": 1, "disabled": 0})
		if not letter_head:
			self.skipTest("Needs a default Letter Head")
		for table, print_format in FORMATS.items():
			with self.subTest(print_format=print_format):
				html = frappe.get_print("YRP Work Order", name, print_format, no_letterhead=0)
				self.assertIn("Receivables" if table == "receivables" else "Deliverables", html)
		self.assertFalse(frappe.db.exists("YRP Work Order Calculated Item", {"parent": name}))
