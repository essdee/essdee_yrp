import frappe
from frappe.tests import IntegrationTestCase

from essdee_yrp.work_order_delivery_location import get_process_delivery_location

SETTINGS = "SD YRP MRP Settings"


class TestWorkOrderDeliveryLocation(IntegrationTestCase):
	def setUp(self):
		self.process = frappe.get_all("YRP Process", pluck="name", limit=2)
		self.location = frappe.get_all("Supplier", pluck="name", limit=1)[0]
		frappe.db.set_single_value(
			SETTINGS,
			{
				"finishing_inward_process": self.process[0],
				"finishing_inward_delivery_location": self.location,
			},
		)

	def tearDown(self):
		frappe.db.rollback()

	def test_finishing_inward_process_returns_configured_location(self):
		self.assertEqual(
			get_process_delivery_location(self.process[0]),
			{
				"delivery_location": self.location,
				"delivery_location_name": frappe.db.get_value("Supplier", self.location, "supplier_name"),
			},
		)

	def test_other_process_returns_nothing(self):
		self.assertIsNone(get_process_delivery_location(self.process[1]))
		self.assertIsNone(get_process_delivery_location(None))

	def test_unset_location_returns_nothing(self):
		frappe.db.set_single_value(SETTINGS, "finishing_inward_delivery_location", None)
		self.assertIsNone(get_process_delivery_location(self.process[0]))
