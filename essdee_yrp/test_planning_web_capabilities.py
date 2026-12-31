from unittest import TestCase
from unittest.mock import ANY, MagicMock, patch

import frappe

from essdee_yrp.planning import lot_workspace, web_workspace


class TestPlanningWebCapabilities(TestCase):
	def setUp(self):
		self.sources = {}
		for alias in (
			"cutting_capabilities", "sewing_workspace", "finishing_workspace",
			"sales_workspace", "fabric_store_workspace",
		):
			patcher = patch.object(getattr(web_workspace, alias), "get_capabilities")
			self.sources[alias] = patcher.start()
			self.addCleanup(patcher.stop)
			self.sources[alias].return_value = {"sections": {}}
		patcher = patch.object(web_workspace.cutting_reports, "get_report_permissions", return_value={"multi-ccr": False})
		self.report_permissions = patcher.start()
		self.addCleanup(patcher.stop)
		patcher = patch.object(
			web_workspace, "can_run_desk_report", return_value=False,
		)
		self.can_run_report = patcher.start()
		self.addCleanup(patcher.stop)
		self.callable_reports = {}
		patcher = patch.object(web_workspace.frappe, "has_permission", return_value=False)
		self.work_order_permissions = patcher.start()
		self.addCleanup(patcher.stop)
		for key in ("inward_quantity", "inhouse_quantity", "month_wise_detail", "process_pending", "size_wise_stock", "colour_wise_diff", "work_in_progress", "supplier_pending", "target_tracking"):
			patcher = patch.object(getattr(web_workspace, key), "can_view", return_value=False)
			self.callable_reports[key] = patcher.start()
			self.addCleanup(patcher.stop)
		patcher = patch.object(web_workspace.target_tracking, "can_write", return_value=False)
		patcher.start()
		self.addCleanup(patcher.stop)
		patcher = patch.object(
			web_workspace, "permission_flags", return_value={"can_read": False, "can_write": False},
		)
		self.lot_permissions = patcher.start()
		self.addCleanup(patcher.stop)

	def test_all_sources_readable(self):
		self.sources["cutting_capabilities"].return_value = {
			"cutting-plans": {"can_read": True, "can_create": True},
		}
		for alias in ("sewing_workspace", "finishing_workspace"):
			self.sources[alias].return_value = {
				"sections": {"plans": {"can_read": True}, "reports": {"can_read": True}},
			}
		self.sources["sales_workspace"].return_value = {
			"sections": {"production_orders": {"label": "Production Orders", "can_read": True}},
		}
		self.sources["fabric_store_workspace"].return_value = {
			"sections": {"work_orders": {"label": "Work Orders", "can_read": True}},
		}
		self.report_permissions.return_value = {
			"cutting-plans": True, "daily-production": False, "stock-balance": True, "multi-ccr": False,
		}
		self.lot_permissions.return_value = {"can_read": True, "can_write": False}
		sections = web_workspace.get_capabilities()["sections"]
		self.assertEqual(set(sections), {
			"cutting_plans", "sewing_plans", "finishing_plans", "lots",
			"production_orders", "work_orders", "box_stickers", "reports",
		})
		self.assertEqual(sections["reports"]["groups"], {
			"cutting": True, "sewing": True, "finishing": True, "production": False,
		})
		self.assertEqual(sections["lots"], {"label": "Lot", "can_read": True, "can_write": False})
		for source in self.sources.values():
			source.assert_called_once_with()
		self.report_permissions.assert_called_with()
		self.lot_permissions.assert_any_call("SD YRP Lot", ("read", "write"))

	def test_nothing_readable(self):
		self.sources["cutting_capabilities"].return_value = {"cutting-plans": {"can_read": False}}
		self.sources["sales_workspace"].return_value = {
			"sections": {"production_orders": {"can_read": False, "can_create": True}},
		}
		self.assertEqual(web_workspace.get_capabilities(), {"sections": {}})

	def test_dispatches_follow_finishing_dispatch_capability(self):
		self.report_permissions.return_value = {"multi-ccr": False}
		dispatches = {"label": "Finishing Plan Dispatch", "can_read": True, "can_create": True}
		self.sources["finishing_workspace"].return_value = {"sections": {"dispatches": dispatches}}
		self.assertEqual(web_workspace.get_capabilities()["sections"]["dispatches"], dispatches)
		self.sources["finishing_workspace"].return_value = {"sections": {"dispatches": {"can_read": False}}}
		self.assertNotIn("dispatches", web_workspace.get_capabilities()["sections"])

	def test_cutting_plans_alone_does_not_grant_reports(self):
		self.report_permissions.return_value = {"cutting-plans": True, "daily-production": False, "multi-ccr": False}
		self.assertNotIn("reports", web_workspace.get_capabilities()["sections"])

	def test_production_reports_follow_endpoint_access(self):
		for key, report in (
			("work_order", "SD YRP Work Order Report"),
			("dispatch_percentage", "SD YRP Dispatch Percentage Report"),
			("work_order_pending", "SD YRP Work Order Pending Report"),
		):
			with self.subTest(key=key):
				self.can_run_report.side_effect = lambda name: name == report
				section = web_workspace.get_capabilities()["sections"]["reports"]
				self.assertTrue(section["groups"]["production"])
				self.assertEqual(set(section["production"]), {key})
				self.assertTrue(section["production"][key]["can_read"])

	def test_bulk_close_card_follows_work_order_read_and_write(self):
		for can_read, can_write in ((False, False), (False, True), (True, False), (True, True)):
			with self.subTest(can_read=can_read, can_write=can_write):
				self.work_order_permissions.side_effect = lambda doctype, permission: (
					doctype == "YRP Work Order" and {"read": can_read, "write": can_write}[permission]
				)
				sections = web_workspace.get_capabilities()["sections"]
				self.assertNotIn("reports", sections)
				if can_read:
					self.assertEqual(sections["bulk_close"], {
						"label": "Bulk Close", "can_read": True, "can_write": can_write,
					})
				else:
					self.assertNotIn("bulk_close", sections)

	def test_b2_capability_and_require_access_share_can_view(self):
		for key, gate in self.callable_reports.items():
			module = getattr(web_workspace, key)
			for allowed in (True, False):
				with self.subTest(key=key, allowed=allowed):
					gate.return_value = allowed
					sections = web_workspace.get_capabilities()["sections"]
					self.assertEqual(key in sections.get("reports", {}).get("production", {}), allowed)
					if allowed:
						module.require_access()
					else:
						with self.assertRaises(frappe.PermissionError):
							module.require_access()

	def test_finishing_plan_reuses_finishing_report_capability(self):
		for allowed in (False, True):
			with self.subTest(allowed=allowed):
				self.sources["finishing_workspace"].return_value = {"sections": {
					"reports": {"can_read": True, "reports": {
						"finishing_plan_report": {"label": "Finishing Plan Report", "can_read": allowed},
					}},
				}}
				section = web_workspace.get_capabilities()["sections"]["reports"]
				self.assertEqual(section["groups"]["production"], allowed)
				self.assertEqual("finishing_plan" in section["production"], allowed)


class TestPlanningLotWrappers(TestCase):
	def test_empty_names_cannot_create_lots(self):
		with patch.object(lot_workspace.lot_editor, "get_lot_form") as get_form, patch.object(
			lot_workspace.lot_editor, "save_lot",
		) as save:
			for name in ("", "  ", None):
				with self.subTest(name=name):
					with self.assertRaises(frappe.PermissionError):
						lot_workspace.get_lot_form(name)
					with self.assertRaises(frappe.PermissionError):
						lot_workspace.save_lot({}, name)
			get_form.assert_not_called()
			save.assert_not_called()

	def test_omitted_names_cannot_create_lots(self):
		with patch.object(lot_workspace.lot_editor, "get_lot_form") as get_form, patch.object(
			lot_workspace.lot_editor, "save_lot",
		) as save:
			with self.assertRaises(frappe.PermissionError):
				lot_workspace.get_lot_form()
			with self.assertRaises(frappe.PermissionError):
				lot_workspace.save_lot({})
			get_form.assert_not_called()
			save.assert_not_called()

	def test_workspace_delegates(self):
		with (
			patch.object(lot_workspace.purchase_lot_workspace, "get_lot_workspace", return_value={"name": "LOT-1"}) as source,
			patch.object(lot_workspace, "LotFlowData") as flow,
			patch.object(lot_workspace.merch_lot_workspace, "get_record_facts", return_value=[{"fieldname": "season", "value": None}]),
		):
			flow.return_value.order_pieces.return_value = {"values": {"S": 5}, "total": 5}
			self.assertEqual(lot_workspace.get_lot_workspace("LOT-1"), {
				"name": "LOT-1", "header": [{"fieldname": "season", "value": None}], "order_pieces": {"values": {"S": 5}, "total": 5},
				"plan_access": ANY, "unlink_ppo": {"visible": False}, "calculate_bom": {"visible": False},
			})
			source.assert_called_once_with("LOT-1")
			flow.assert_called_once_with("LOT-1")

	def test_workspace_exposes_calculate_bom_with_the_merch_conditions(self):
		cases = (
			(True, "", {"visible": True, "allowed": True, "reason": ""}),
			(True, "Run Calculate Order Items first.", {"visible": True, "allowed": False, "reason": "Run Calculate Order Items first."}),
			(False, "", {"visible": False}),
		)
		for can_write, block, expected in cases:
			payload = {"name": "LOT-1", "permissions": {"can_write": can_write}}
			with (
				self.subTest(can_write=can_write, block=block),
				patch.object(lot_workspace.purchase_lot_workspace, "get_lot_workspace", return_value=payload),
				patch.object(lot_workspace, "LotFlowData"),
				patch.object(lot_workspace.merch_lot_workspace, "get_record_facts", return_value=[]),
				patch.object(lot_workspace.merch_lot_workspace, "get_bom_block", return_value=block),
				patch.object(lot_workspace.lot_ppo, "get_unlink_ppo_capability", return_value={"visible": False}),
			):
				capability = lot_workspace.get_lot_workspace("LOT-1")["calculate_bom"]
				self.assertEqual({key: capability.get(key) for key in expected}, expected)
				if can_write:
					self.assertEqual(capability["label"], "Calculate BOM")

	def test_lot_flow_context_returns_status_item_and_cloth_programs(self):
		doc = MagicMock(status="", item="POLO")
		doc.name = "LOT-1"
		doc.get.return_value = [{"cloth_item": "JERSEY"}]
		program = [{"colour": "Red", "weight": 12}]
		with (
			patch.object(lot_workspace.frappe, "get_doc", return_value=doc),
			patch.object(lot_workspace, "fetch_fabric_program_details", return_value=[{"cloth_item": "JERSEY", "program": program, "steps": []}]) as fetch,
		):
			self.assertEqual(lot_workspace.get_lot_flow_context("LOT-1"), {
				"name": "LOT-1", "status": "Open", "item": "POLO", "fabrics": [{"cloth_item": "JERSEY", "program": program}],
			})
		doc.check_permission.assert_called_once_with("read")
		fetch.assert_called_once_with(doc)

	def test_lot_flow_context_requires_lot_read(self):
		doc = MagicMock()
		doc.check_permission.side_effect = frappe.PermissionError
		with (
			patch.object(lot_workspace.frappe, "get_doc", return_value=doc),
			patch.object(lot_workspace, "fetch_fabric_program_details") as fetch,
		):
			with self.assertRaises(frappe.PermissionError):
				lot_workspace.get_lot_flow_context("LOT-1")
		fetch.assert_not_called()

	def test_process_flow_wrappers_delegate_to_shared_endpoints(self):
		cases = (
			("get_lot_process_flow", "get_process_flow", ("LOT-1",)),
			("get_lot_step_detail", "get_step_detail", ("LOT-1", "Cutting")),
			("get_lot_work_order_detail", "get_work_order_detail", ("WO-1",)),
		)
		for wrapper, method, arguments in cases:
			with self.subTest(wrapper=wrapper), patch.object(lot_workspace.lot_process_flow, method, return_value={"ok": True}) as source:
				self.assertEqual(getattr(lot_workspace, wrapper)(*arguments), {"ok": True})
				source.assert_called_once_with(*arguments)

	def test_save_delegates_with_modified_timestamp(self):
		values = {"status": "Open"}
		with patch.object(lot_workspace.lot_editor, "save_lot", return_value={"name": "LOT-1"}) as source:
			self.assertEqual(lot_workspace.save_lot(values, "LOT-1", "ts"), {"name": "LOT-1"})
			source.assert_called_once_with(values, "LOT-1", "ts")

	def test_other_wrappers_delegate(self):
		cases = (
			(lot_workspace.lot_documents, "get_lot_documents", ("LOT-1",)),
			(lot_workspace.lot_documents, "get_lot_document", ("LOT-1", "YRP Work Order", "WO-1")),
			(lot_workspace.lot_editor, "get_lot_form", ("LOT-1",)),
			(lot_workspace.lot_editor, "get_lot_production_detail_context", ("IPD-1", "ITEM-1", "PPO-1")),
			(lot_workspace.lot_editor, "get_lot_production_order_item", ("PPO-1",)),
		)
		for module, method, arguments in cases:
			with self.subTest(method=method), patch.object(module, method, return_value={"ok": True}) as source:
				self.assertEqual(getattr(lot_workspace, method)(*arguments), {"ok": True})
				source.assert_called_once_with(*arguments)
