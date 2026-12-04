from unittest import TestCase
from unittest.mock import patch

import frappe

from essdee_yrp.fabric_store import web_workspace as fabric_store
from essdee_yrp.merch import web_workspace as merch
from essdee_yrp.merch_purchase import web_workspace as merch_purchase

DOCTYPE = "SD YRP Fabric Bill"


def only_fabric_bill(*allowed):
	def has_permission(doctype, ptype="read", *args, **kwargs):
		return doctype == DOCTYPE and ptype in allowed

	return has_permission


class TestFabricBillWebCapabilities(TestCase):
	"""The read-only Fabric Bills card follows Fabric Bill read permission in Merch, Purchase and Fabric Store."""

	def setUp(self):
		frappe.set_user("Administrator")

	def test_fabric_store_section_is_read_only_even_with_full_permissions(self):
		with patch(
			"frappe.has_permission", side_effect=only_fabric_bill("read", "create", "write", "delete")
		):
			section = fabric_store.get_capabilities()["sections"]["fabric_bills"]
		self.assertEqual(
			section,
			{
				"doctype": DOCTYPE,
				"label": "Fabric Bills",
				"can_read": True,
				"can_create": False,
			},
		)

	def test_fabric_store_hides_unreadable_fabric_bills(self):
		with patch("frappe.has_permission", return_value=False):
			self.assertNotIn("fabric_bills", fabric_store.get_capabilities()["sections"])

	def test_merch_section_reads_fabric_bills(self):
		with patch("frappe.has_permission", side_effect=only_fabric_bill("read")):
			section = merch.get_capabilities()["sections"]["fabric_bills"]
		self.assertEqual(section, {"label": "Fabric Bills", "can_read": True, "can_create": False})

	def test_merch_purchase_carries_the_merch_section(self):
		with patch("frappe.has_permission", side_effect=only_fabric_bill("read", "create")):
			section = merch_purchase.get_capabilities()["sections"]["fabric_bills"]
		self.assertTrue(section["can_read"])
		self.assertFalse(section["can_create"])

	def test_administrator_sees_fabric_bills_everywhere(self):
		self.assertEqual(
			merch.get_capabilities()["sections"]["fabric_bills"],
			{"label": "Fabric Bills", "can_read": True, "can_create": False},
		)
		self.assertFalse(fabric_store.get_capabilities()["sections"]["fabric_bills"]["can_create"])
		self.assertIn("fabric_bills", fabric_store.get_capabilities()["sections"])
		self.assertIn("fabric_bills", merch_purchase.get_capabilities()["sections"])
