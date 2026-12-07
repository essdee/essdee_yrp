import frappe
from frappe.utils import flt

from essdee_yrp.essdee_yrp.doctype.sd_yrp_po_material_request.test_sd_yrp_po_material_request import (
	TestSDYRPPOMaterialRequest,
)
from essdee_yrp.fabric_store.documents.purchase_order import get_purchase_order_editor
from essdee_yrp.merch_purchase import po_material_request_workspace as workspace


class TestPOMaterialRequestWorkspace(TestSDYRPPOMaterialRequest):
	def _values(self, *lots):
		doc = self._request(*lots)
		return {
			"posting_date": "2026-12-03",
			"lots": [{"lot": lot.name} for lot in lots],
			"cloth_programs": [row.as_dict() for row in doc.cloth_programs],
		}

	def test_preview_is_read_only_and_uses_add_weight_for_yarn(self):
		values = self._values(self.lot_a)
		row = next(row for row in values["cloth_programs"] if row["colour"] == self.red)
		row["additional_weight"] = 10
		before = frappe.db.count("SD YRP PO Material Request")
		preview = workspace.preview_po_material_request(values)
		self.assertEqual(frappe.db.count("SD YRP PO Material Request"), before)
		self.assertEqual(self._preview_yarn_qty(preview, self.lot_a.name, self.red), 20)

	def _preview_yarn_qty(self, preview, lot, colour):
		return sum(
			flt(row["qty"]) for row in preview["yarns"] if row["lot"] == lot and row["yarn_colour"] == colour
		)

	def test_save_new_update_and_stale_modified_guard(self):
		values = self._values(self.lot_a)
		saved = workspace.save_po_material_request(values)
		name = saved["record"]["name"]
		red = next(row for row in values["cloth_programs"] if row["colour"] == self.red)
		red["additional_weight"] = 10
		updated = workspace.save_po_material_request(values, name, saved["record"]["modified"])
		self.assertEqual(self._preview_yarn_qty(updated, self.lot_a.name, self.red), 20)
		with self.assertRaises(frappe.TimestampMismatchError):
			workspace.save_po_material_request(values, name, "2000-01-01 00:00:00")

	def test_fetch_yarns_resets_add_weight_to_lot_saved_values(self):
		values = self._values(self.lot_a)
		next(row for row in values["cloth_programs"] if row["colour"] == self.red)["additional_weight"] = 7
		saved = workspace.save_po_material_request(values)
		saved = workspace.submit_po_material_request(saved["record"]["name"], saved["record"]["modified"])
		fetched = workspace.fetch_po_material_request_yarns({"lots": [{"lot": self.lot_a.name}]})
		red_row = next(row for row in fetched["cloth_programs"] if row["colour"] == self.red)
		self.assertEqual(flt(red_row["additional_weight"]), 7)

	def test_submit_cancel_and_delete_draft(self):
		values = self._values(self.lot_a, self.lot_b)
		next(
			row
			for row in values["cloth_programs"]
			if row["lot"] == self.lot_a.name and row["colour"] == self.red
		)["additional_weight"] = 10
		draft = workspace.save_po_material_request(values)
		submitted = workspace.submit_po_material_request(draft["record"]["name"], draft["record"]["modified"])
		self.assertEqual(submitted["record"]["docstatus"], 1)
		self.assertEqual(submitted["permissions"]["can_cancel"], True)
		self.lot_a.reload()
		additions = frappe.parse_json(self.lot_a.cloth_program_additions)["totals"]
		self.assertIn(10, [flt(row["additional_weight"]) for row in additions if row["colour"] == self.red])
		cancelled = workspace.cancel_po_material_request(
			submitted["record"]["name"], submitted["record"]["modified"]
		)
		self.assertEqual(cancelled["record"]["docstatus"], 2)
		to_delete = workspace.save_po_material_request(self._values(self.lot_a))
		self.assertTrue(
			workspace.delete_po_material_request(
				to_delete["record"]["name"], to_delete["record"]["modified"]
			)["deleted"]
		)
		with self.assertRaises(frappe.PermissionError):
			workspace.delete_po_material_request(cancelled["record"]["name"], cancelled["record"]["modified"])

	def test_capability_permissions_and_purchase_order_source_prefill(self):
		capabilities = workspace.get_po_material_request_list_capabilities()
		self.assertTrue(capabilities["can_read"])
		self.assertTrue(capabilities["can_create"])
		request = workspace.save_po_material_request(self._values(self.lot_a))
		submitted = workspace.submit_po_material_request(
			request["record"]["name"], request["record"]["modified"]
		)
		supplier = frappe.db.get_value("Supplier", {}, "name")
		payload = get_purchase_order_editor(
			source={
				"po_material_request": submitted["record"]["name"],
				"delivery_location": supplier,
				"delivery_date": "2026-12-10",
			}
		)
		self.assertTrue(payload["item_groups"])
		rows = [row for group in payload["item_groups"] for row in group.get("items", [])]
		self.assertEqual(
			sorted((row["dimensions"]["lot"], flt(row["values"]["default"]["qty"])) for row in rows),
			sorted((row["lot"], flt(row["qty"])) for row in submitted["yarns"]),
		)
		self.assertEqual(payload["values"]["default_delivery_location"], supplier)
		self.assertEqual(payload["values"]["schedule_date"], "2026-12-10")

	def test_save_keeps_the_ticked_colours_and_supplier(self):
		supplier = frappe.db.get_value("Supplier", {}, "name")
		values = {**self._values(self.lot_a), "supplier": supplier}
		next(row for row in values["cloth_programs"] if row["colour"] == self.red)["selected"] = 0
		saved = workspace.save_po_material_request(values)
		reloaded = workspace.get_po_material_request_workspace(saved["record"]["name"])
		self.assertEqual(reloaded["record"]["supplier"], supplier)
		self.assertEqual(
			{(row["colour"], row["selected"]) for row in reloaded["cloth_programs"]},
			{(self.red, 0), (self.navy, 1)},
		)
		self.assertEqual(self._preview_yarn_qty(reloaded, self.lot_a.name, self.red), 0)
		self.assertEqual(self._preview_yarn_qty(reloaded, self.lot_a.name, self.greige), 10)

	def test_rows_without_a_selection_default_to_ticked(self):
		values = self._values(self.lot_a)
		for row in values["cloth_programs"]:
			row.pop("selected", None)
		preview = workspace.preview_po_material_request(values)
		self.assertEqual({row["selected"] for row in preview["cloth_programs"]}, {1})
		self.assertEqual(self._preview_yarn_qty(preview, self.lot_a.name, self.red), 15)

	def test_submit_and_save_need_a_draft(self):
		draft = workspace.save_po_material_request(self._values(self.lot_a))
		submitted = workspace.submit_po_material_request(draft["record"]["name"], draft["record"]["modified"])
		name, modified = submitted["record"]["name"], submitted["record"]["modified"]
		with self.assertRaises(frappe.PermissionError):
			workspace.submit_po_material_request(name, modified)
		with self.assertRaises(frappe.PermissionError):
			workspace.save_po_material_request(self._values(self.lot_a), name, modified)

	def test_user_without_access_cannot_preview_or_write(self):
		values = self._values(self.lot_a)
		draft = workspace.save_po_material_request(values)
		frappe.set_user("Guest")
		try:
			for call in (
				lambda: workspace.preview_po_material_request(values),
				lambda: workspace.fetch_po_material_request_yarns(values),
				lambda: workspace.save_po_material_request(values),
				lambda: workspace.get_po_material_request_workspace(draft["record"]["name"]),
				lambda: workspace.submit_po_material_request(
					draft["record"]["name"], draft["record"]["modified"]
				),
			):
				with self.assertRaises(frappe.PermissionError):
					call()
			self.assertEqual(
				workspace.get_po_material_request_list_capabilities(),
				{"can_read": False, "can_create": False},
			)
		finally:
			frappe.set_user("Administrator")
