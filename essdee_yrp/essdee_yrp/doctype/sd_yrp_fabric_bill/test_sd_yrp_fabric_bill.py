from unittest.mock import patch

import frappe
from frappe.tests import IntegrationTestCase
from yrp.yrp.doctype.yrp_purchase_invoice.test_yrp_purchase_invoice import _work_order_for_invoice

from essdee_yrp.fabric_bill import api


def search(fabric_bill, txt=""):
	return api.search_work_orders("YRP Work Order", txt, "name", 0, 50, {"fabric_bill": fabric_bill})


class TestSDYRPFabricBill(IntegrationTestCase):
	"""Fabric Bill closing on Work Order submit/link and reopening on cancel; all rolled back."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		# The shared helper picks any host Lot, which may track cut bundles.
		for target in (
			"essdee_yrp.cutting.movement.validate_movement_required",
			"essdee_yrp.work_order_hooks.validate_lot_process_selection",
		):
			patcher = patch(target)
			patcher.start()
			cls.addClassCleanup(patcher.stop)

	def setUp(self):
		frappe.set_user("Administrator")
		self.addCleanup(frappe.set_user, "Administrator")

	def make_bill(self, **values):
		return frappe.get_doc({"doctype": "SD YRP Fabric Bill", **values}).insert()

	def draft_work_order(self):
		# Only the Work Order skips submit; the helper's Process Cost must still submit.
		with patch.object(type(frappe.new_doc("YRP Work Order")), "submit", lambda self: None):
			return _work_order_for_invoice(qty=1)

	def test_new_bill_is_unclosed_with_optional_fields(self):
		bill = self.make_bill()
		self.assertEqual(bill.status, "Unclosed")
		self.assertTrue(bill.name.startswith("YRP-FB-"))

	def test_status_cannot_be_set_by_user(self):
		bill = self.make_bill(status="Closed")
		self.assertEqual(bill.status, "Unclosed")

	def bill_for(self, work_order, **values):
		return self.make_bill(lots=[{"lot": work_order.lot}], supplier=work_order.supplier, **values)

	def test_draft_work_order_closes_bill_on_submit(self):
		work_order = self.draft_work_order()
		bill = self.bill_for(work_order)
		api.link_work_order(bill.name, work_order.name)
		bill.reload()
		self.assertEqual((bill.status, bill.work_order), ("Unclosed", work_order.name))
		work_order.submit()
		self.assertEqual(frappe.db.get_value("SD YRP Fabric Bill", bill.name, "status"), "Closed")

	def test_linking_submitted_work_order_closes_bill(self):
		work_order = _work_order_for_invoice(qty=1)
		bill = self.bill_for(work_order)
		result = api.link_work_order(bill.name, work_order.name)
		self.assertEqual((result["status"], result["work_order"]), ("Closed", work_order.name))

	def test_cancelled_work_order_reopens_bill(self):
		work_order = _work_order_for_invoice(qty=1)
		bill = self.bill_for(work_order)
		api.link_work_order(bill.name, work_order.name)
		work_order.reload()
		work_order.cancel()
		bill.reload()
		self.assertEqual((bill.status, bill.work_order), ("Unclosed", None))

	def test_cancelled_work_order_cannot_be_linked(self):
		work_order = _work_order_for_invoice(qty=1)
		bill = self.bill_for(work_order)
		work_order.cancel()
		with self.assertRaisesRegex(frappe.ValidationError, "cancelled"):
			api.link_work_order(bill.name, work_order.name)

	def test_closed_bill_cannot_be_relinked(self):
		work_order = _work_order_for_invoice(qty=1)
		bill = self.bill_for(work_order)
		api.link_work_order(bill.name, work_order.name)
		with self.assertRaisesRegex(frappe.ValidationError, "Closed"):
			api.link_work_order(bill.name, work_order.name)

	def test_work_order_with_other_lot_or_supplier_cannot_be_linked(self):
		work_order = _work_order_for_invoice(qty=1)
		other_lot = frappe.db.get_value("SD YRP Lot", {"name": ["!=", work_order.lot]}, "name")
		other_supplier = frappe.db.get_value("Supplier", {"name": ["!=", work_order.supplier]}, "name")
		for bill in (
			self.make_bill(lots=[{"lot": other_lot}], supplier=work_order.supplier),
			self.make_bill(lots=[{"lot": work_order.lot}], supplier=other_supplier),
		):
			with self.assertRaisesRegex(frappe.ValidationError, "does not match"):
				api.link_work_order(bill.name, work_order.name)

	def test_work_order_search_lists_only_matching_open_work_orders(self):
		matching = _work_order_for_invoice(qty=1)
		cancelled = self.draft_work_order()
		cancelled.db_set({"lot": matching.lot, "supplier": matching.supplier, "docstatus": 2})
		other = _work_order_for_invoice(qty=1)
		bill = self.bill_for(matching)
		found = [row[0] for row in search(bill.name)]
		self.assertIn(matching.name, found)
		self.assertNotIn(cancelled.name, found)
		self.assertNotIn(other.name, found)
		self.assertEqual(search(self.make_bill(supplier=matching.supplier).name), [])

	def test_images_and_comments_are_added_to_unclosed_bill(self):
		created = api.save_fabric_bill(images=["/private/files/fb-one.png"], comments="Shade A")
		updated = api.add_fabric_bill_images(created["name"], ["/private/files/fb-two.png"])
		self.assertEqual(updated["images"], ["/private/files/fb-one.png", "/private/files/fb-two.png"])
		self.assertEqual(updated["comments"], "Shade A")

	def test_closed_bill_images_are_read_only(self):
		bill = self.make_bill(images=[{"image": "/private/files/fb-one.png"}])
		bill.db_set("status", "Closed")
		with self.assertRaisesRegex(frappe.ValidationError, "Closed"):
			api.add_fabric_bill_images(bill.name, ["/private/files/fb-two.png"])
		bill.reload()
		bill.images = []
		with self.assertRaisesRegex(frappe.ValidationError, "Closed"):
			bill.save()

	def test_list_search_matches_lot_and_shows_supplier_name(self):
		lot = frappe.db.get_value("SD YRP Lot", {}, "name")
		supplier, supplier_name = frappe.db.get_value("Supplier", {}, ["name", "supplier_name"])
		bill = self.make_bill(lots=[{"lot": lot}], supplier=supplier)
		rows = api.get_fabric_bills(search=lot, page_length=500)["rows"]
		row = next(row for row in rows if row["name"] == bill.name)
		self.assertEqual(row["supplier_name"], supplier_name)
		self.assertEqual(api.get_fabric_bill(bill.name)["supplier_name"], supplier_name)

	def test_work_order_defaults_from_bill(self):
		lots = frappe.get_all("SD YRP Lot", pluck="name", limit=2)
		process = frappe.db.get_value("YRP Process", {}, "name")
		supplier = frappe.db.get_value("Supplier", {}, "name")
		bill = self.make_bill(lots=[{"lot": lot} for lot in lots], process_name=process, supplier=supplier)
		self.assertEqual(
			api.get_work_order_defaults(bill.name),
			{"lot": lots[0] if lots else None, "process_name": process, "supplier": supplier},
		)


class TestFabricUserPermissions(IntegrationTestCase):
	"""Fabric User creates, reads and edits every Unclosed bill, but not a Closed one."""

	def setUp(self):
		frappe.set_user("Administrator")
		self.addCleanup(frappe.set_user, "Administrator")
		self.user = frappe.get_doc(
			{
				"doctype": "User",
				"email": f"fabric-{frappe.generate_hash(length=8)}@example.com",
				"first_name": "Fabric Test",
				"send_welcome_email": 0,
				"roles": [{"role": "Fabric User"}],
			}
		).insert(ignore_permissions=True)

	def test_fabric_user_sees_bills_of_others_and_edits_unclosed(self):
		other = frappe.get_doc({"doctype": "SD YRP Fabric Bill"}).insert()
		frappe.set_user(self.user.name)
		names = [row["name"] for row in api.get_fabric_bills(status="Unclosed", page_length=500)["rows"]]
		self.assertIn(other.name, names)
		self.assertTrue(frappe.has_permission("SD YRP Fabric Bill", "write", doc=other.name))
		self.assertFalse(frappe.has_permission("SD YRP Fabric Bill", "delete", doc=other.name))
		created = api.save_fabric_bill(supplier=frappe.db.get_value("Supplier", {}, "name"))
		self.assertEqual(created["status"], "Unclosed")

	def test_fabric_user_cannot_edit_closed_bill(self):
		bill = frappe.get_doc({"doctype": "SD YRP Fabric Bill"}).insert()
		bill.db_set("status", "Closed")
		frappe.set_user(self.user.name)
		self.assertTrue(frappe.has_permission("SD YRP Fabric Bill", "read", doc=bill.name))
		self.assertFalse(frappe.has_permission("SD YRP Fabric Bill", "write", doc=bill.name))
		with self.assertRaises(frappe.PermissionError):
			api.save_fabric_bill(name=bill.name, supplier=None)

	def test_fabric_user_reads_picker_masters(self):
		frappe.set_user(self.user.name)
		for doctype in ("SD YRP Lot", "YRP Process", "Supplier"):
			self.assertTrue(frappe.has_permission(doctype, "read"), doctype)


class TestWebStaffPermissions(IntegrationTestCase):
	"""/web staff read bills and link Work Orders, but never create or edit them."""

	@classmethod
	def setUpClass(cls):
		super().setUpClass()
		for target in (
			"essdee_yrp.cutting.movement.validate_movement_required",
			"essdee_yrp.work_order_hooks.validate_lot_process_selection",
		):
			patcher = patch(target)
			patcher.start()
			cls.addClassCleanup(patcher.stop)

	def setUp(self):
		frappe.set_user("Administrator")
		self.addCleanup(frappe.set_user, "Administrator")
		self.user = frappe.get_doc(
			{
				"doctype": "User",
				"email": f"merch-{frappe.generate_hash(length=8)}@example.com",
				"first_name": "Merch Test",
				"send_welcome_email": 0,
				"roles": [{"role": "Merch User"}],
			}
		).insert(ignore_permissions=True)

	def test_staff_read_and_link_but_cannot_edit(self):
		work_order = _work_order_for_invoice(qty=1)
		bill = frappe.get_doc(
			{
				"doctype": "SD YRP Fabric Bill",
				"lots": [{"lot": work_order.lot}],
				"supplier": work_order.supplier,
			}
		).insert()
		frappe.set_user(self.user.name)
		for ptype in ("create", "write", "delete"):
			self.assertFalse(frappe.has_permission("SD YRP Fabric Bill", ptype, doc=bill.name), ptype)
		self.assertFalse(api.get_fabric_bill(bill.name)["can_write"])
		with self.assertRaises(frappe.PermissionError):
			api.save_fabric_bill(name=bill.name, comments="edited in /web")
		with self.assertRaises(frappe.PermissionError):
			api.save_fabric_bill(comments="new from /web")
		self.assertEqual(api.link_work_order(bill.name, work_order.name)["status"], "Closed")

	def test_fabric_user_cannot_link_work_orders(self):
		work_order = _work_order_for_invoice(qty=1)
		bill = frappe.get_doc(
			{
				"doctype": "SD YRP Fabric Bill",
				"lots": [{"lot": work_order.lot}],
				"supplier": work_order.supplier,
			}
		).insert()
		self.user.remove_roles("Merch User")
		self.user.add_roles("Fabric User")
		frappe.set_user(self.user.name)
		with self.assertRaises(frappe.PermissionError):
			api.link_work_order(bill.name, work_order.name)

	def test_staff_close_bill_without_work_order(self):
		bill = frappe.get_doc({"doctype": "SD YRP Fabric Bill"}).insert()
		frappe.set_user(self.user.name)
		result = api.close_bill(bill.name)
		self.assertEqual((result["status"], result["work_order"]), ("Closed", None))
		frappe.set_user("Administrator")
		self.assertTrue(
			frappe.db.exists(
				"Version",
				{"ref_doctype": "SD YRP Fabric Bill", "docname": bill.name, "owner": self.user.name},
			)
		)
		with self.assertRaisesRegex(frappe.ValidationError, "already Closed"):
			api.close_bill(bill.name)

	def test_fabric_user_cannot_close_bill(self):
		bill = frappe.get_doc({"doctype": "SD YRP Fabric Bill"}).insert()
		self.user.remove_roles("Merch User")
		self.user.add_roles("Fabric User")
		frappe.set_user(self.user.name)
		with self.assertRaises(frappe.PermissionError):
			api.close_bill(bill.name)

	def test_cancelled_work_order_keeps_manually_closed_bill_closed(self):
		work_order = _work_order_for_invoice(qty=1)
		bill = frappe.get_doc({"doctype": "SD YRP Fabric Bill"}).insert()
		api.close_bill(bill.name)
		work_order.reload()
		work_order.cancel()
		self.assertEqual(frappe.db.get_value("SD YRP Fabric Bill", bill.name, "status"), "Closed")
