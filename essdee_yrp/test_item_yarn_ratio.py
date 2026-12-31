"""Item yarn-ratio validation and SD YRP synchronization tests."""

import frappe
from frappe.tests import IntegrationTestCase

from essdee_yrp.purchase.item_editor import create_item, get_item_editor, update_item
from essdee_yrp.sd_yrp_sync import upsert_item


def _ensure_group():
	name = "_Test Item Yarn Ratio Group"
	if not frappe.db.exists("Item Group", name):
		frappe.get_doc(
			{
				"doctype": "Item Group",
				"item_group_name": name,
				"is_group": 0,
				"parent_item_group": "All Item Groups",
			}
		).insert(ignore_permissions=True)
	return name


def _ensure_uom():
	if not frappe.db.exists("UOM", "Kg"):
		frappe.get_doc({"doctype": "UOM", "uom_name": "Kg"}).insert(ignore_permissions=True)
	return "Kg"


def _ensure_yarn(name):
	if not frappe.db.exists("Item", name):
		frappe.get_doc(
			{
				"doctype": "Item",
				"item_code": name,
				"item_name": name,
				"item_group": _ensure_group(),
				"stock_uom": _ensure_uom(),
				"is_stock_item": 1,
				**(
					{"gst_hsn_code": "999900"}
					if frappe.get_meta("Item").has_field("gst_hsn_code")
					and frappe.db.exists("GST HSN Code", "999900")
					else {}
				),
			}
		).insert(ignore_permissions=True)
	return name


def _add_yarn_attribute(yarn, attribute):
	if not frappe.db.exists("Item Attribute", attribute):
		frappe.get_doc(
			{
				"doctype": "Item Attribute",
				"attribute_name": attribute,
			}
		).insert(ignore_permissions=True)
	doc = frappe.get_doc("Item", yarn)
	if attribute not in {row.attribute for row in doc.get("attributes") or []}:
		doc.append("attributes", {"attribute": attribute})
		doc.save(ignore_permissions=True)


class TestItemYarnRatio(IntegrationTestCase):
	def setUp(self):
		self.yarn_a = _ensure_yarn("_Test Synced Yarn A")
		self.yarn_b = _ensure_yarn("_Test Synced Yarn B")
		self.cloth = "_Test Synced Cloth Recipe"

	def _payload(self, rows, **overrides):
		return {
			"doctype": "Item",
			"name": self.cloth,
			"name1": self.cloth,
			"item_group": _ensure_group(),
			"stock_uom": _ensure_uom(),
			"is_stock_item": 1,
			"is_cloth_item": 1,
			"is_purchase_item": 0,
			"yarn_ratio_details": rows,
			**overrides,
		}

	def _editor_values(self, **overrides):
		return {
			"name": f"_Test Bought Cloth {frappe.generate_hash(length=8)}",
			"item_group": _ensure_group(),
			"stock_uom": _ensure_uom(),
			"gst_hsn_code": frappe.db.exists("GST HSN Code", "999900"),
			"attributes": [],
			"is_cloth_item": 1,
			"is_purchase_item": 1,
			**overrides,
		}

	def _update(self, name, **overrides):
		editor = get_item_editor(name)
		return update_item(name, {**editor["values"], **overrides}, editor["modified"])["values"]

	def test_sync_inserts_and_replaces_item_yarn_ratio_rows(self):
		upsert_item(
			self._payload(
				[
					{
						"doctype": "SD YRP Item Yarn Ratio",
						"name": "_test-sync-yarn-row-a",
						"yarn_item": self.yarn_a,
						"ratio": 60,
					},
					{
						"doctype": "SD YRP Item Yarn Ratio",
						"name": "_test-sync-yarn-row-b",
						"yarn_item": self.yarn_b,
						"ratio": 40,
					},
				]
			)
		)
		item = frappe.get_doc("Item", self.cloth)
		self.assertEqual(
			[(row.yarn_item, row.ratio) for row in item.yarn_ratio_details],
			[(self.yarn_a, 60), (self.yarn_b, 40)],
		)

		upsert_item(
			self._payload(
				[
					{
						"doctype": "SD YRP Item Yarn Ratio",
						"name": "_test-sync-yarn-row-a2",
						"yarn_item": self.yarn_a,
						"ratio": 100,
					},
				]
			)
		)
		item.reload()
		self.assertEqual(
			[(row.yarn_item, row.ratio) for row in item.yarn_ratio_details],
			[(self.yarn_a, 100)],
		)

	def test_colour_is_the_supported_yarn_variant_attribute(self):
		colour_yarn = _ensure_yarn("_Test Colour Variant Yarn")
		_add_yarn_attribute(colour_yarn, "Colour")
		upsert_item(
			self._payload(
				[
					{
						"doctype": "SD YRP Item Yarn Ratio",
						"yarn_item": colour_yarn,
						"ratio": 100,
					}
				]
			)
		)
		self.assertEqual(
			frappe.get_doc("Item", self.cloth).yarn_ratio_details[0].yarn_item,
			colour_yarn,
		)

		unsupported_yarn = _ensure_yarn("_Test Unsupported Variant Yarn")
		_add_yarn_attribute(unsupported_yarn, "Dia")
		with self.assertRaisesRegex(frappe.ValidationError, "may only use the Colour"):
			upsert_item(
				self._payload(
					[
						{
							"doctype": "SD YRP Item Yarn Ratio",
							"yarn_item": unsupported_yarn,
							"ratio": 100,
						}
					]
				)
			)

	def test_sync_rejects_non_100_ratio(self):
		with self.assertRaisesRegex(frappe.ValidationError, "exactly 100"):
			upsert_item(
				self._payload(
					[
						{
							"doctype": "SD YRP Item Yarn Ratio",
							"yarn_item": self.yarn_a,
							"ratio": 90,
						},
					]
				)
			)

	def test_purchased_cloth_saves_without_yarn_ratio(self):
		name = create_item(self._editor_values())["name"]
		values = get_item_editor(name)["values"]
		self.assertEqual((values["is_cloth_item"], values["is_purchase_item"]), (1, 1))
		self.assertEqual(values["yarn_ratio_details"], [])
		frappe.get_doc("Item", name).save()

	def test_cloth_that_is_not_purchased_needs_yarn_ratio(self):
		with self.assertRaisesRegex(frappe.ValidationError, "Add at least one Yarn Ratio"):
			create_item(self._editor_values(is_purchase_item=0))
		name = create_item(self._editor_values())["name"]
		with self.assertRaisesRegex(frappe.ValidationError, "Add at least one Yarn Ratio"):
			self._update(name, is_purchase_item=0)

	def test_purchase_item_is_saved_and_defaults_to_the_stored_value(self):
		name = create_item(self._editor_values(is_cloth_item=0, is_purchase_item=0))["name"]
		self.assertEqual(frappe.db.get_value("Item", name, "is_purchase_item"), 0)
		editor = get_item_editor(name)
		editor["values"].pop("is_purchase_item")
		update_item(name, editor["values"], editor["modified"])
		self.assertEqual(frappe.db.get_value("Item", name, "is_purchase_item"), 0)
		self.assertEqual(self._update(name, is_purchase_item=1)["is_purchase_item"], 1)

	def test_ticking_purchase_item_keeps_saved_yarn_ratio_rows(self):
		rows = [{"yarn_item": self.yarn_a, "ratio": 60}, {"yarn_item": self.yarn_b, "ratio": 40}]
		name = create_item(self._editor_values(is_purchase_item=0, yarn_ratio_details=rows))["name"]
		values = self._update(name, is_purchase_item=1)
		self.assertEqual(
			[(row["yarn_item"], row["ratio"]) for row in values["yarn_ratio_details"]],
			[(self.yarn_a, 60), (self.yarn_b, 40)],
		)

	def test_purchased_cloth_checks_the_yarn_rows_it_has(self):
		name = create_item(self._editor_values())["name"]
		for rows, message in (
			([{"yarn_item": self.yarn_a, "ratio": 50}], "exactly 100"),
			([{"yarn_item": self.yarn_a, "ratio": 100}, {"yarn_item": "", "ratio": None}], "select a Yarn Item"),
		):
			with self.assertRaisesRegex(frappe.ValidationError, message):
				create_item(self._editor_values(yarn_ratio_details=rows))
			with self.assertRaisesRegex(frappe.ValidationError, message):
				self._update(name, yarn_ratio_details=rows)
			with self.assertRaisesRegex(frappe.ValidationError, message):
				upsert_item(self._payload(rows, is_purchase_item=1))

	def test_sync_needs_no_yarn_ratio_for_purchased_cloth(self):
		upsert_item(self._payload([], is_purchase_item=1))
		self.assertEqual(frappe.get_doc("Item", self.cloth).yarn_ratio_details, [])
		payload = self._payload([])
		payload.pop("is_purchase_item")
		upsert_item(payload)
		with self.assertRaisesRegex(frappe.ValidationError, "Add at least one Yarn Ratio"):
			upsert_item(self._payload([]))

	def test_desk_shows_yarn_ratio_for_every_cloth(self):
		fields = frappe.get_file_json(frappe.get_app_path("essdee_yrp", "fixtures", "custom_field.json"))
		field = next(row for row in fields if row["name"] == "Item-yarn_ratio_details")
		self.assertEqual(field["depends_on"], "eval:doc.is_cloth_item")
