"""update_item over HTTP: a cancelled Item Price must not lock the Item attribute list."""

from unittest import TestCase
from unittest.mock import patch

import frappe
from frappe.tests.test_api import make_request
from frappe.utils import get_test_client, nowdate

METHOD = "/api/method/essdee_yrp.purchase.item_editor.update_item"


class TestItemEditorHTTP(TestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		self.created = []
		self.addCleanup(self._delete_created)
		token = frappe.generate_hash(length=8)
		self.manager = self._make_user(f"item-http-manager-{token}@example.test", "Item Manager")
		self.reader = self._make_user(f"item-http-reader-{token}@example.test", "Purchase User")
		self.uom = self._insert({"doctype": "UOM", "uom_name": f"HTTP Unit {token}"})
		self.item_group = self._insert(
			{
				"doctype": "Item Group",
				"item_group_name": f"HTTP Group {token}",
				"parent_item_group": frappe.db.get_value("Item Group", {"parent_item_group": ["is", "not set"]}),
			}
		)
		self.attribute = self._insert({"doctype": "Item Attribute", "attribute_name": f"HTTP Colour {token}"})
		self.supplier = self._insert(
			{
				"doctype": "Supplier",
				"supplier_name": f"HTTP Supplier {token}",
				"supplier_group": frappe.db.get_value("Supplier Group", {"is_group": 0}),
			}
		)
		self.item = self._insert(
			{
				"doctype": "Item",
				"item_code": f"HTTP Item {token}",
				"item_name": f"HTTP Item {token}",
				"item_group": self.item_group,
				"stock_uom": self.uom,
			}
		)
		self.price = self._insert(
			{
				"doctype": "YRP Item Price",
				"item_name": self.item,
				"supplier": self.supplier,
				"uom": self.uom,
				"from_date": nowdate(),
				"item_price_values": [{"moq": 0, "price": 10, "lead_time": 1}],
			}
		)
		frappe.db.commit()

	def _insert(self, values):
		doc = frappe.get_doc(values).insert(ignore_permissions=True, ignore_mandatory=True)
		self.created.append((doc.doctype, doc.name))
		return doc.name

	def _make_user(self, email, role):
		return self._insert(
			{
				"doctype": "User",
				"email": email,
				"first_name": "Item HTTP",
				"send_welcome_email": 0,
				"roles": [{"role": role}],
			}
		)

	def _delete_created(self):
		frappe.db.rollback()
		frappe.set_user("Administrator")
		mappings = frappe.get_all("Item Variant Attribute", filters={"parent": self.item}, pluck="mapping")
		for doctype, name in reversed(self.created):
			if doctype == "YRP Item Price":
				frappe.db.set_value(doctype, name, "docstatus", 0)
			frappe.delete_doc(doctype, name, force=True, ignore_permissions=True)
		for mapping in filter(None, mappings):
			frappe.delete_doc("YRP Item Item Attribute Mapping", mapping, force=True, ignore_missing=True)
		frappe.db.commit()

	def _set_price(self, state, docstatus):
		frappe.db.set_value("YRP Item Price", self.price, {"workflow_state": state, "docstatus": docstatus})
		frappe.db.commit()

	def _post(self, user):
		def authenticate():
			form = frappe._dict(frappe.form_dict)
			frappe.set_user(user)
			frappe.local.form_dict = form

		item = frappe.db.get_value("Item", self.item, ["item_name", "modified"], as_dict=True)
		values = {
			"name": item.item_name,
			"item_group": self.item_group,
			"stock_uom": self.uom,
			"attributes": [{"attribute": self.attribute, "values": []}],
		}
		with patch("frappe.app.validate_auth", side_effect=authenticate):
			response = make_request(
				target=get_test_client(use_cookies=False).post,
				args=(METHOD,),
				kwargs={
					"json": {"name": self.item, "values": values, "expected_modified": str(item.modified)}
				},
				site=frappe.local.site,
			)
		frappe.db.rollback()
		return response

	def _stored_attributes(self):
		return frappe.get_all("Item Variant Attribute", filters={"parent": self.item}, pluck="attribute")

	def test_cancelled_price_lets_the_attribute_be_added(self):
		self._set_price("Expired", 2)
		response = self._post(self.manager)

		self.assertEqual(response.status_code, 200, response.get_data()[:500])
		message = response.json["message"]
		self.assertEqual([row["attribute"] for row in message["values"]["attributes"]], [self.attribute])
		self.assertEqual([price["docstatus"] for price in message["item_prices"]], [2])
		self.assertEqual(self._stored_attributes(), [self.attribute])

	def test_approved_price_still_locks_the_attribute_list(self):
		self._set_price("Approved", 1)
		response = self._post(self.manager)

		self.assertEqual(response.status_code, 417, response.get_data()[:500])
		self.assertIn("after stock or prices exist", response.get_data(as_text=True))
		self.assertEqual(self._stored_attributes(), [])

	def test_user_without_item_write_permission_is_denied(self):
		self._set_price("Expired", 2)
		response = self._post(self.reader)

		self.assertEqual(response.status_code, 403, response.get_data()[:500])
		self.assertEqual(self._stored_attributes(), [])
