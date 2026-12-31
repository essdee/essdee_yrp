"""YRP posts stock by the template's flag, so a non-stock template with movements must fail the verification."""

import frappe
from frappe.tests import IntegrationTestCase

from essdee_yrp.migration.live import _verify_stock_templates


class StockTemplateVerificationTest(IntegrationTestCase):
	def add_movement(self, template_flag, **movement):
		name = f"_Retired Stock {frappe.generate_hash(length=8)}"
		group, uom = frappe.db.get_value("Item Group", {}, "name"), frappe.db.get_value("UOM", {}, "name")
		frappe.db.bulk_insert(
			"Item",
			["name", "item_code", "has_variants", "variant_of", "is_stock_item", "item_group", "stock_uom"],
			[
				(name, name, 1, None, template_flag, group, uom),
				(f"{name}-1", f"{name}-1", 0, name, 1, group, uom),
			],
		)
		entry = frappe.new_doc("YRP Stock Ledger Entry", item=f"{name}-1", qty=5, **movement)
		entry.name = frappe.generate_hash(length=10)
		entry.db_insert()
		return f"Item {name} has YRP stock but is not a stock item"

	def test_only_a_non_stock_template_with_movements_fails(self):
		self.assertIn(self.add_movement(0), _verify_stock_templates())
		self.assertNotIn(self.add_movement(1), _verify_stock_templates())
		self.assertNotIn(self.add_movement(0, is_cancelled=1), _verify_stock_templates())
