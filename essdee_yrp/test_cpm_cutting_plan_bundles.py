from pathlib import Path
from types import SimpleNamespace
from unittest import TestCase
from unittest.mock import MagicMock, patch

import frappe

from essdee_yrp.cutting import parent_adapter
from essdee_yrp.essdee_yrp.doctype.sd_yrp_cut_panel_movement import (
	sd_yrp_cut_panel_movement as cpm_controller,
)
from essdee_yrp.essdee_yrp.doctype.sd_yrp_cut_panel_movement.sd_yrp_cut_panel_movement import (
	_get_cut_bundle_unmoved_data,
)
from essdee_yrp.essdee_yrp.doctype.sd_yrp_cutting_laysheet.sd_yrp_cutting_laysheet import (
	SDYRPCuttingLaySheet,
)
from essdee_yrp.essdee_yrp.doctype.sd_yrp_cutting_plan.sd_yrp_cutting_plan import SDYRPCuttingPlan

CPM_MODULE = "essdee_yrp.essdee_yrp.doctype.sd_yrp_cut_panel_movement.sd_yrp_cut_panel_movement"
CPM_JS = Path(cpm_controller.__file__).with_name("sd_yrp_cut_panel_movement.js")


def _ledger_row(name, lay_no, bundle_no, colour="Navy", panel="Front", collapsed=0, supplier="CUT-SUP"):
	return frappe._dict(
		name=name,
		cbm_key=f"LOT-{supplier}-{lay_no}-{bundle_no}-A-ITEM-M-{colour}-{panel}",
		lay_no=lay_no,
		bundle_no=bundle_no,
		colour=colour,
		panel=panel,
		size="M",
		shade="A",
		supplier=supplier,
		collapsed_bundle=collapsed,
		quantity_after_transaction=10,
		posting_datetime="2026-12-01 10:00:00",
		creation="2026-12-01 10:00:00",
		set_combination=frappe.as_json({"major_colour": colour}),
	)


def _source_ledger_row(
	voucher_no,
	lay_no,
	*,
	lot="LOT-1",
	voucher_type="SD YRP Cutting LaySheet",
	is_cancelled=0,
	transformed=0,
	is_collapsed=0,
	supplier="CUT-SUP",
):
	return {
		"voucher_type": voucher_type,
		"voucher_no": voucher_no,
		"lot": lot,
		"lay_no": lay_no,
		"is_cancelled": is_cancelled,
		"transformed": transformed,
		"is_collapsed": is_collapsed,
		"supplier": supplier,
	}


class TestCpmCuttingPlanBundleFiltering(TestCase):
	def setUp(self):
		self.ipd = frappe._dict(
			is_set_item=0,
			stiching_item_details=[frappe._dict(stiching_attribute_value="Front")],
			set_item_combination_details=[],
		)
		self.plan = MagicMock(name="CP-1", lot="LOT-1", version="V3")
		self.plan.name = "CP-1"
		self.ledger = {
			"EXACT-1": _ledger_row("EXACT-1", lay_no=1, bundle_no=1),
			"EXACT-2": _ledger_row("EXACT-2", lay_no=2, bundle_no=1),
			"EXACT-3": _ledger_row("EXACT-3", lay_no=3, bundle_no=1),
			"COLLAPSED-0": _ledger_row("COLLAPSED-0", lay_no=0, bundle_no=0, collapsed=1),
		}

	def _fetch(
		self,
		cutting_plan,
		laysheets,
		source_ledger=None,
		*,
		from_location="CUT-SUP",
		movement_from_cutting=None,
	):
		if source_ledger is None:
			source_ledger = [
				_source_ledger_row(
					row["name"],
					row["lay_no"],
					is_cancelled=1 if row["status"] == "Cancelled" else 0,
				)
				for row in laysheets
				if row["status"] != "Started"
			]

		def _matches(row, filters):
			for field, condition in (filters or {}).items():
				value = row.get(field)
				if isinstance(condition, list):
					op, target = condition[0], condition[1]
					if op == "!=" and value == target:
						return False
					if op == "in" and value not in target:
						return False
				elif value != condition:
					return False
			return True

		def fake_get_all(doctype, filters=None, pluck=None, distinct=False, **_kwargs):
			if doctype == "SD YRP Cutting LaySheet":
				rows = [row for row in laysheets if _matches(row, filters)]
			elif doctype == "SD YRP Cut Bundle Movement Ledger":
				rows = [row for row in source_ledger if _matches(row, filters)]
			else:
				return []
			if pluck:
				values = [row[pluck] for row in rows]
				return list(dict.fromkeys(values)) if distinct else values
			return rows

		def fake_latest_rows(filters):
			rows = [
				row
				for row in self.ledger.values()
				if row.collapsed_bundle == filters["collapsed_bundle"]
				and row.supplier == filters["supplier"]
			]
			lay_filter = filters.get("lay_no")
			if isinstance(lay_filter, list) and lay_filter[0] == "in":
				allowed = set(lay_filter[1])
				rows = [row for row in rows if row.lay_no in allowed]
			return rows

		def fake_get_doc(doctype, name):
			if doctype == "SD YRP Cutting Plan":
				self.plan.name = name
				return self.plan
			if doctype == "SD YRP Cutting LaySheet":
				return frappe._dict(cutting_laysheet_accessory_details=[])
			return self.ledger[name]

		if movement_from_cutting is None:
			movement_from_cutting = 1 if cutting_plan else 0

		with (
			patch(f"{CPM_MODULE}.frappe.get_doc", side_effect=fake_get_doc),
			patch(f"{CPM_MODULE}.frappe.get_all", side_effect=fake_get_all),
			patch(f"{CPM_MODULE}.attribute_db.get_value", return_value="IPD-1"),
			patch(f"{CPM_MODULE}.get_ipd_primary_values", return_value=["M"]),
			patch(f"{CPM_MODULE}.frappe.get_cached_doc", return_value=self.ipd),
			patch(f"{CPM_MODULE}._get_latest_available_bundle_rows", side_effect=fake_latest_rows),
		):
			return _get_cut_bundle_unmoved_data(
				from_location,
				"LOT-1",
				"2026-12-02",
				"12:00:00",
				movement_from_cutting,
				cutting_plan=cutting_plan,
				get_collapsed=True,
			)

	def test_plan_without_laysheets_shows_no_exact_bundles(self):
		laysheets = [
			{"name": "CLS-2", "cutting_plan": "CP-OTHER", "lay_no": 1, "status": "Label Printed"},
			{"name": "CLS-3", "cutting_plan": "CP-OTHER", "lay_no": 2, "status": "Label Printed"},
		]
		result = self._fetch("CP-EMPTY", laysheets)
		self.assertEqual(result["data"], {})
		# Collapsed rows carry lay_no=0 (no usable lay_no), so they are left as-is.
		self.assertEqual(len(result["collapsed_details"]), 1)
		self.assertEqual(result["collapsed_details"][0]["lay_no"], 0)

	def test_plan_with_laysheets_shows_only_its_lays(self):
		laysheets = [
			{"name": "CLS-1", "cutting_plan": "CP-A", "lay_no": 1, "status": "Label Printed"},
			{"name": "CLS-2", "cutting_plan": "CP-B", "lay_no": 2, "status": "Label Printed"},
			{"name": "CLS-3", "cutting_plan": "CP-A", "lay_no": 3, "status": "Label Printed"},
		]
		result = self._fetch("CP-A", laysheets)
		lays = [row["lay_no"] for row in result["data"]["Navy"]["data"]]
		self.assertEqual(lays, [1, 3])

	def test_cancelled_laysheet_on_plan_does_not_leak_other_plans_bundles(self):
		laysheets = [
			{"name": "CLS-1", "cutting_plan": "CP-A", "lay_no": 1, "status": "Cancelled"},
			{"name": "CLS-2", "cutting_plan": "CP-B", "lay_no": 1, "status": "Label Printed"},
		]
		result = self._fetch("CP-A", laysheets)
		self.assertEqual(result["data"], {})

	def test_started_laysheets_without_ledger_rows_do_not_leak_sister_plan_bundles(self):
		laysheets = [
			{"name": "CLS-1", "cutting_plan": "CP-STARTED", "lay_no": 1, "status": "Started"},
			{"name": "CLS-2", "cutting_plan": "CP-STARTED", "lay_no": 2, "status": "Started"},
			{"name": "CLS-3", "cutting_plan": "CP-BUNDLED", "lay_no": 1, "status": "Label Printed"},
			{"name": "CLS-4", "cutting_plan": "CP-BUNDLED", "lay_no": 2, "status": "Label Printed"},
		]
		source_ledger = [
			_source_ledger_row("CLS-3", lay_no=1),
			_source_ledger_row("CLS-4", lay_no=2),
		]
		started_result = self._fetch("CP-STARTED", laysheets, source_ledger)
		self.assertEqual(started_result["data"], {})

		bundled_result = self._fetch("CP-BUNDLED", laysheets, source_ledger)
		lays = [row["lay_no"] for row in bundled_result["data"]["Navy"]["data"]]
		self.assertEqual(lays, [1, 2])

	def test_edited_bundle_with_transformed_source_row_still_shows_for_plan(self):
		laysheets = [
			{"name": "CLS-1", "cutting_plan": "CP-A", "lay_no": 1, "status": "Label Printed"},
		]
		source_ledger = [
			_source_ledger_row("CLS-1", lay_no=1, transformed=1, supplier="CUT-SUP"),
		]
		result = self._fetch("CP-A", laysheets, source_ledger)
		lays = [row["lay_no"] for row in result["data"]["Navy"]["data"]]
		self.assertEqual(lays, [1])

	def test_bundle_moved_to_another_supplier_still_shows_for_plan(self):
		laysheets = [
			{"name": "CLS-2", "cutting_plan": "CP-A", "lay_no": 2, "status": "Label Printed"},
		]
		source_ledger = [
			_source_ledger_row("CLS-2", lay_no=2, supplier="CUT-SUP"),
		]
		self.ledger["MOVED-2"] = _ledger_row("MOVED-2", lay_no=2, bundle_no=1, supplier="STITCH-SUP")
		result = self._fetch(
			"CP-A",
			laysheets,
			source_ledger,
			from_location="STITCH-SUP",
			movement_from_cutting=0,
		)
		lays = [row["lay_no"] for row in result["data"]["Navy"]["data"]]
		self.assertEqual(lays, [2])

	def test_without_cutting_plan_shows_all_lot_bundles(self):
		laysheets = [
			{"name": "CLS-1", "cutting_plan": "CP-A", "lay_no": 1, "status": "Label Printed"},
		]
		result = self._fetch(None, laysheets)
		lays = [row["lay_no"] for row in result["data"]["Navy"]["data"]]
		self.assertEqual(lays, [1, 2, 3])
		self.assertEqual(len(result["collapsed_details"]), 1)

	def test_desk_form_handles_cutting_plan_change_on_draft(self):
		source = CPM_JS.read_text()
		self.assertIn("cutting_plan(frm)", source)
		self.assertIn("movement_from_cutting(frm)", source)


class TestCuttingPlanLaySheetDeleteStatusUnit(TestCase):
	def _make_plan(self, cp_status, weights, docstatus=1):
		rows = [SimpleNamespace(weight=w, required_weight=10) for w in weights]
		doc = MagicMock()
		doc.name = "CP-TEST"
		doc.doctype = "SD YRP Cutting Plan"
		doc.docstatus = docstatus
		doc.cp_status = cp_status
		doc.cutting_plan_cloth_details = rows
		doc._fabric_receipt_status.side_effect = (
			lambda *, force=False: SDYRPCuttingPlan._fabric_receipt_status(doc, force=force)
		)
		return doc

	def test_last_laysheet_deleted_reverts_cp_status_for_all_three_fabric_states(self):
		cases = (
			([0, 0], "Planned"),
			([4, 0], "Fabric Partially Received"),
			([10, 10], "Ready to Cut"),
		)
		for weights, expected in cases:
			with self.subTest(expected=expected):
				plan = self._make_plan("Cutting In Progress", weights)
				ls = SimpleNamespace(cutting_plan="CP-TEST", cutting_order=None)
				with (
					patch.object(
						frappe.db,
						"exists",
						side_effect=lambda dt, flt=None: dt == "SD YRP Cutting Plan",
					),
					patch.object(frappe, "get_doc", return_value=plan),
					patch.object(frappe.db, "get_single_value", return_value=0),
					patch.object(frappe.db, "set_value") as set_value,
				):
					SDYRPCuttingLaySheet.after_delete(ls)
				set_value.assert_called_once_with(
					"SD YRP Cutting Plan",
					{"name": "CP-TEST", "docstatus": 1},
					"cp_status",
					expected,
					update_modified=False,
				)

	def test_deleting_laysheet_when_another_remains_leaves_status_unchanged(self):
		ls = SimpleNamespace(cutting_plan="CP-TEST", cutting_order=None)
		with (
			patch.object(frappe.db, "exists", return_value="CLS-REMAINING"),
			patch.object(frappe.db, "set_value") as set_value,
		):
			SDYRPCuttingLaySheet.after_delete(ls)
		set_value.assert_not_called()

	def test_deleting_last_laysheet_leaves_completed_and_cancelled_plans_unchanged(self):
		for cp_status, docstatus in (("Completed", 1), ("Cancelled", 2), ("Draft", 0)):
			with self.subTest(cp_status=cp_status, docstatus=docstatus):
				plan = self._make_plan(cp_status, [10, 10], docstatus=docstatus)
				ls = SimpleNamespace(cutting_plan="CP-TEST", cutting_order=None)
				with (
					patch.object(
						frappe.db,
						"exists",
						side_effect=lambda dt, flt=None: dt == "SD YRP Cutting Plan",
					),
					patch.object(frappe, "get_doc", return_value=plan),
					patch.object(frappe.db, "set_value") as set_value,
				):
					SDYRPCuttingLaySheet.after_delete(ls)
				set_value.assert_not_called()

	def test_new_laysheet_with_lay_no_gt_1_sets_cutting_in_progress(self):
		for pre_status in ("Planned", "Fabric Partially Received", "Ready to Cut"):
			with self.subTest(pre_status=pre_status):
				ls = SimpleNamespace(cutting_plan="CP-TEST", cutting_order=None, lay_no=2)
				with (
					patch.object(frappe.db, "get_value", return_value=pre_status),
					patch.object(frappe.db, "set_value") as set_value,
					patch(
						"essdee_yrp.essdee_yrp.doctype.sd_yrp_cutting_laysheet.sd_yrp_cutting_laysheet.update_cutting_plan_dates"
					),
				):
					SDYRPCuttingLaySheet.after_insert(ls)
				set_value.assert_called_once_with(
					"SD YRP Cutting Plan",
					{"name": "CP-TEST", "docstatus": 1},
					"cp_status",
					"Cutting In Progress",
					update_modified=False,
				)

	def test_new_laysheet_with_lay_no_gt_1_does_not_downgrade_partially_completed(self):
		ls = SimpleNamespace(cutting_plan="CP-TEST", cutting_order=None, lay_no=3)
		with (
			patch.object(frappe.db, "get_value", return_value="Partially Completed"),
			patch.object(frappe.db, "set_value") as set_value,
			patch(
				"essdee_yrp.essdee_yrp.doctype.sd_yrp_cutting_laysheet.sd_yrp_cutting_laysheet.update_cutting_plan_dates"
			),
		):
			SDYRPCuttingLaySheet.after_insert(ls)
		set_value.assert_not_called()

	def test_cutting_order_last_laysheet_delete_and_next_insert(self):
		ls = SimpleNamespace(cutting_plan=None, cutting_order="CTO-TEST", lay_no=2)
		with (
			patch.object(
				frappe.db,
				"exists",
				side_effect=lambda dt, flt=None: dt == "SD YRP Cutting Order",
			),
			patch.object(frappe.db, "get_value", return_value=(1, "Cutting In Progress")),
			patch.object(frappe.db, "set_value") as set_value,
		):
			SDYRPCuttingLaySheet.after_delete(ls)
		set_value.assert_called_once_with(
			"SD YRP Cutting Order",
			{"name": "CTO-TEST", "docstatus": 1},
			"co_status",
			"Submitted",
			update_modified=False,
		)

		with (
			patch.object(frappe.db, "get_value", return_value="Submitted"),
			patch.object(frappe.db, "set_value") as set_value,
			patch(
				"essdee_yrp.essdee_yrp.doctype.sd_yrp_cutting_laysheet.sd_yrp_cutting_laysheet.update_cutting_order_dates"
			),
		):
			SDYRPCuttingLaySheet.after_insert(ls)
		set_value.assert_called_once_with(
			"SD YRP Cutting Order",
			{"name": "CTO-TEST", "docstatus": 1},
			"co_status",
			"Cutting In Progress",
			update_modified=False,
		)


class TestCpmAndLaySheetStatusIntegration(TestCase):
	def setUp(self):
		self.user = frappe.session.user
		frappe.set_user("Administrator")
		frappe.db.savepoint("cpm_cutting_plan_bundles")

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback(save_point="cpm_cutting_plan_bundles")
		frappe.set_user(self.user)

	def test_db_plan_without_laysheets_vs_plan_with_laysheets_and_no_plan(self):
		sample = frappe.db.sql(
			"""
			SELECT cbml.lot, cbml.supplier, cp.name AS active_plan
			FROM `tabSD YRP Cut Bundle Movement Ledger` cbml
			JOIN `tabSD YRP Cutting LaySheet` cls
				ON cls.lot = cbml.lot AND cls.lay_no = cbml.lay_no AND cls.status != 'Cancelled'
			JOIN `tabSD YRP Cutting Plan` cp
				ON cp.name = cls.cutting_plan AND cp.docstatus = 1 AND cp.version != 'V1'
			WHERE cbml.is_cancelled = 0 AND cbml.collapsed_bundle = 0
				AND cbml.is_collapsed = 0 AND cbml.transformed = 0
				AND cbml.quantity_after_transaction > 0
			ORDER BY cbml.posting_datetime DESC
			LIMIT 1
			""",
			as_dict=True,
		)
		if not sample:
			self.skipTest("No active cut bundle stock with submitted non-V1 Cutting Plan.")

		lot = sample[0].lot
		supplier = sample[0].supplier
		active_plan_name = sample[0].active_plan
		active_plan = frappe.get_doc("SD YRP Cutting Plan", active_plan_name)

		# Create a second submitted Cutting Plan for the same lot with NO laysheets.
		empty_plan = frappe.copy_doc(active_plan)
		empty_plan.docstatus = 0
		empty_plan.lay_no = 0
		empty_plan.cp_status = "Draft"
		empty_plan.amended_from = None
		empty_plan.insert(ignore_permissions=True)
		frappe.db.set_value("SD YRP Cutting Plan", empty_plan.name, {"docstatus": 1, "cp_status": "Ready to Cut"})

		now_date = frappe.utils.nowdate()
		empty_res = _get_cut_bundle_unmoved_data(
			supplier, lot, now_date, "23:59:59", 1, cutting_plan=empty_plan.name, get_collapsed=False
		)
		self.assertEqual(empty_res["data"], {})

		plan_lays = set(
			frappe.get_all(
				"SD YRP Cutting LaySheet",
				filters={"cutting_plan": active_plan_name, "status": ["!=", "Cancelled"]},
				pluck="lay_no",
			)
		)
		active_res = _get_cut_bundle_unmoved_data(
			supplier, lot, now_date, "23:59:59", 1, cutting_plan=active_plan_name, get_collapsed=False
		)
		active_returned_lays = {
			row["lay_no"]
			for colour in active_res["data"].values()
			for row in colour["data"]
		}
		self.assertTrue(active_returned_lays)
		self.assertTrue(active_returned_lays.issubset(plan_lays))

		all_res = _get_cut_bundle_unmoved_data(
			supplier, lot, now_date, "23:59:59", 0, cutting_plan=None, get_collapsed=False
		)
		all_returned_lays = {
			row["lay_no"]
			for colour in all_res["data"].values()
			for row in colour["data"]
		}
		self.assertTrue(active_returned_lays.issubset(all_returned_lays))

	def test_db_delete_last_laysheet_reverts_status_and_next_laysheet_restarts_cutting(self):
		row = frappe.db.sql(
			"""
			SELECT cp.name AS cutting_plan, cm.name AS cutting_marker
			FROM `tabSD YRP Cutting Plan` cp
			JOIN `tabSD YRP Cutting Marker` cm
				ON cm.cutting_plan = cp.name AND cm.docstatus = 1
			WHERE cp.docstatus = 1
				AND IFNULL(cp.cutting_location, '') IN ('', 'Machine Cutting', 'Manual Cutting')
				AND EXISTS (
					SELECT 1 FROM `tabSD YRP Cutting Plan Cloth Detail` c
					WHERE c.parent = cp.name AND c.required_weight > 0
				)
			ORDER BY cp.creation DESC
			LIMIT 1
			""",
			as_dict=True,
		)
		spreader, cutter = frappe.db.get_value(
			"SD YRP Cutting LaySheet",
			{"cutting_spreader": ["is", "set"], "cutter": ["is", "set"]},
			["cutting_spreader", "cutter"],
		) or (None, None)
		if not row or not spreader or not cutter:
			self.skipTest("No submitted Cutting Plan with marker, spreader, and cutter on this site.")

		cp_name = row[0].cutting_plan
		cm_name = row[0].cutting_marker

		# Clean slate inside savepoint for this plan.
		for existing_ls in frappe.get_all("SD YRP Cutting LaySheet", filters={"cutting_plan": cp_name}, pluck="name"):
			frappe.db.delete("SD YRP Cutting LaySheet", {"name": existing_ls})

		def set_cloth_weights(mode):
			cloth_rows = frappe.get_all(
				"SD YRP Cutting Plan Cloth Detail",
				filters={"parent": cp_name},
				fields=["name", "required_weight"],
			)
			for idx, cloth in enumerate(cloth_rows):
				if mode == "none":
					weight = 0
				elif mode == "partial":
					weight = cloth.required_weight / 2 if idx == 0 else 0
				else:
					weight = cloth.required_weight
				frappe.db.set_value("SD YRP Cutting Plan Cloth Detail", cloth.name, "weight", weight, update_modified=False)

		def make_laysheet():
			doc = frappe.new_doc("SD YRP Cutting LaySheet")
			doc.cutting_plan = cp_name
			doc.cutting_marker = cm_name
			doc.cutting_spreader = spreader
			doc.cutter = cutter
			doc.insert(ignore_permissions=True)
			return doc

		# 1. Start Ready to Cut, insert Lay 1 and Lay 2 -> Cutting In Progress
		set_cloth_weights("full")
		frappe.db.set_value("SD YRP Cutting Plan", cp_name, {"lay_no": 0, "cp_status": "Ready to Cut"}, update_modified=False)
		ls1 = make_laysheet()
		self.assertEqual(ls1.lay_no, 1)
		self.assertEqual(frappe.db.get_value("SD YRP Cutting Plan", cp_name, "cp_status"), "Cutting In Progress")

		ls2 = make_laysheet()
		self.assertEqual(ls2.lay_no, 2)

		# 2. Delete Lay 1 (one laysheet left) -> stays Cutting In Progress
		frappe.delete_doc("SD YRP Cutting LaySheet", ls1.name, ignore_permissions=True)
		self.assertEqual(frappe.db.get_value("SD YRP Cutting Plan", cp_name, "cp_status"), "Cutting In Progress")

		# 3. Delete last laysheet (Lay 2) with full fabric -> Ready to Cut; lay_no stays 2
		frappe.delete_doc("SD YRP Cutting LaySheet", ls2.name, ignore_permissions=True)
		cp_status, lay_no = frappe.db.get_value("SD YRP Cutting Plan", cp_name, ["cp_status", "lay_no"])
		self.assertEqual(cp_status, "Ready to Cut")
		self.assertEqual(lay_no, 2)

		# 4. Insert next laysheet (lay_no == 3 > 1) -> Cutting In Progress
		ls3 = make_laysheet()
		self.assertEqual(ls3.lay_no, 3)
		self.assertEqual(frappe.db.get_value("SD YRP Cutting Plan", cp_name, "cp_status"), "Cutting In Progress")

		# 5. Delete last laysheet with partial fabric -> Fabric Partially Received
		set_cloth_weights("partial")
		frappe.delete_doc("SD YRP Cutting LaySheet", ls3.name, ignore_permissions=True)
		self.assertEqual(frappe.db.get_value("SD YRP Cutting Plan", cp_name, "cp_status"), "Fabric Partially Received")

		# 6. Insert next laysheet (lay_no == 4 > 1) from Fabric Partially Received -> Cutting In Progress
		ls4 = make_laysheet()
		self.assertEqual(ls4.lay_no, 4)
		self.assertEqual(frappe.db.get_value("SD YRP Cutting Plan", cp_name, "cp_status"), "Cutting In Progress")

		# 7. Delete last laysheet with zero fabric -> Planned
		set_cloth_weights("none")
		frappe.delete_doc("SD YRP Cutting LaySheet", ls4.name, ignore_permissions=True)
		self.assertEqual(frappe.db.get_value("SD YRP Cutting Plan", cp_name, "cp_status"), "Planned")

		# 8. Completed plan is not touched on last laysheet delete
		set_cloth_weights("full")
		frappe.db.set_value("SD YRP Cutting Plan", cp_name, "cp_status", "Ready to Cut", update_modified=False)
		ls5 = make_laysheet()
		frappe.db.set_value("SD YRP Cutting Plan", cp_name, "cp_status", "Completed", update_modified=False)
		frappe.delete_doc("SD YRP Cutting LaySheet", ls5.name, ignore_permissions=True)
		self.assertEqual(frappe.db.get_value("SD YRP Cutting Plan", cp_name, "cp_status"), "Completed")
