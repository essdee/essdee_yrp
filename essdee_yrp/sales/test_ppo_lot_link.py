import frappe
from frappe.tests import IntegrationTestCase

from essdee_yrp import production_order_workflow
from essdee_yrp.sales import ppo_lot_link

LOT = "SD YRP Lot"


def search(txt):
	return [row[0] for row in ppo_lot_link.get_unlinked_lots(LOT, txt, "name", 0, 50, {})]


class TestPpoLotLink(IntegrationTestCase):
	def setUp(self):
		self.order = frappe.db.get_value(
			"YRP Production Order", {"docstatus": 1, "item": ["is", "set"]}, ["name", "item"], as_dict=True
		)
		self.detail = frappe.db.get_value("YRP Item Production Detail", {}, "name")
		if not self.order or not self.detail:
			self.skipTest("Needs a submitted Production Order and an Item Production Detail")
		frappe.db.savepoint("ppo_lot_link")
		self.addCleanup(frappe.db.rollback, save_point="ppo_lot_link")
		self.lots = {key: self.make_lot(f"ZZPPOLINK-{key}") for key in ("fresh", "ppo", "item", "ipd")}
		frappe.db.set_value(LOT, self.lots["ppo"], "production_order", self.order.name)
		frappe.db.set_value(LOT, self.lots["item"], "item", self.order.item)
		frappe.db.set_value(LOT, self.lots["ipd"], "production_detail", self.detail)

	def make_lot(self, lot_name):
		lot = frappe.new_doc(LOT)
		lot.lot_name = lot_name
		lot.insert(ignore_permissions=True)
		return lot.name

	def test_query_lists_only_lots_without_ppo_item_and_ipd(self):
		self.assertEqual(search("ZZPPOLINK-"), [self.lots["fresh"]])
		for key in ("ppo", "item", "ipd"):
			with self.subTest(key=key):
				self.assertEqual(search(self.lots[key]), [])

	def test_link_rejects_lot_with_ppo_item_or_ipd(self):
		expected = {"ppo": self.order.name, "item": self.order.item, "ipd": self.detail}
		for key, value in expected.items():
			with self.subTest(key=key), self.assertRaises(frappe.ValidationError) as raised:
				production_order_workflow.link_lot(self.order.name, self.lots[key])
			self.assertIn(f"Lot {self.lots[key]} is already linked to", str(raised.exception))
			self.assertIn(value, str(raised.exception))

	def test_link_attaches_fresh_lot(self):
		production_order_workflow.link_lot(self.order.name, self.lots["fresh"])
		values = frappe.db.get_value(LOT, self.lots["fresh"], ["production_order", "item"], as_dict=True)
		self.assertEqual(values, {"production_order": self.order.name, "item": self.order.item})
