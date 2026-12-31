from contextlib import nullcontext
from unittest.mock import MagicMock, call, patch

import frappe
from frappe.tests import IntegrationTestCase, UnitTestCase
from frappe.utils import flt, nowtime, today
from yrp.attribute_links import value as attribute_value
from yrp.utils import get_variant_attr_details
from yrp.yrp.doctype.yrp_delivery_challan.yrp_delivery_challan import _get_warehouse_for_supplier
from yrp.yrp.doctype.yrp_supplier.yrp_supplier import get_primary_address

from essdee_yrp import fabric_grn
from essdee_yrp.finishing import drafts, packing_grn, transactions, views
from essdee_yrp.finishing.loose_piece import get_loose_piece_stock_variant


class TestFinishingDrafts(UnitTestCase):
	def test_draft_is_committed_before_submit_and_submit_errors_propagate(self):
		doc = MagicMock()
		doc.submit.side_effect = frappe.ValidationError("short")
		order = MagicMock()
		order.attach_mock(doc.save, "save")
		with patch.object(drafts.frappe.db, "commit") as commit:
			order.attach_mock(commit, "commit")
			order.attach_mock(doc.submit, "submit")
			with self.assertRaisesRegex(frappe.ValidationError, "short"):
				drafts.save_draft_then_submit(doc)
		self.assertEqual(order.mock_calls, [call.save(), call.commit(), call.submit()])

	def test_create_dc_reuses_the_plan_draft_for_the_same_source_entry(self):
		draft = MagicMock()
		with (
			patch.object(transactions.drafts, "get_draft_delivery_challan", return_value=draft) as find,
			patch.object(transactions, "set_delivery_challan_values") as set_values,
			patch.object(transactions.drafts, "save_draft_then_submit", return_value="DC-9") as keep,
			patch.object(transactions.frappe, "new_doc") as new_doc,
		):
			name = transactions.create_delivery_challan(
				{}, "ITEM", "WO-1", "LOT-1", "S-1", "NA", "FP-1", "2026-12-07", source_entry="IE-1"
			)
		self.assertEqual(name, "DC-9")
		find.assert_called_once_with("WO-1", "LOT-1", "IE-1")
		self.assertIs(set_values.call_args.args[0], draft)
		keep.assert_called_once_with(draft)
		new_doc.assert_not_called()

	def test_draft_dc_lookup_matches_only_its_source_entry(self):
		rows = [
			frappe._dict(name="DC-2", finishing_source_entry="IE-1"),
			frappe._dict(name="DC-1", finishing_source_entry=None),
		]
		with (
			patch.object(drafts, "get_draft_delivery_challans", return_value=rows),
			patch.object(drafts.frappe, "get_doc", side_effect=lambda _doctype, name: name),
		):
			self.assertEqual(drafts.get_draft_delivery_challan("WO", "LOT"), "DC-1")
			self.assertEqual(drafts.get_draft_delivery_challan("WO", "LOT", "IE-1"), "DC-2")
			self.assertIsNone(drafts.get_draft_delivery_challan("WO", "LOT", "IE-2"))

	def test_dc_type_follows_the_draft_flags(self):
		self.assertEqual(drafts.get_delivery_challan_type(frappe._dict(loose_piece_dc=1)), "return_qty")
		self.assertEqual(drafts.get_delivery_challan_type(frappe._dict(pack_piece_dc=1)), "pack_return")
		self.assertEqual(drafts.get_delivery_challan_type(frappe._dict()), "balance")

	def test_grn_prefill_sums_sizes_and_restores_batches(self):
		grn = frappe._dict(
			name="GRN-1",
			delivery_location="S-1",
			actual_date="2026-12-05",
			items=[
				frappe._dict(item_variant="V-S", quantity=2),
				frappe._dict(item_variant="V-S", quantity=1),
				frappe._dict(item_variant="V-M", quantity=4),
			],
			packing_batches=[frappe._dict(colour="Red", box_quantity=3, ratio_json='{"S": 1, "M": 2}')],
		)
		plan = frappe._dict(work_order="WO", lot="LOT", production_detail="IPD")
		with (
			patch.object(drafts, "get_draft_grn", return_value=grn),
			patch.object(drafts.frappe.db, "get_value", return_value="Size"),
			patch.object(
				drafts, "get_variant_attr_details", side_effect=lambda variant: {"Size": variant[-1]}
			),
		):
			prefill = drafts.get_grn_prefill(plan)
		self.assertEqual(prefill["quantities"], {"S": 3, "M": 4})
		self.assertEqual(prefill["actual_date"], "2026-12-05")
		self.assertEqual(
			prefill["packing_batches"], [{"colour": "Red", "box_quantity": 3, "ratio": {"S": 1, "M": 2}}]
		)


class TestPackingGrnProblemsTogether(UnitTestCase):
	def test_piece_and_accessory_shortages_are_raised_in_one_error(self):
		def accessories(_grn, _work_order, _ipd, _garments, problems):
			problems.append("BUTTON - Need: 10, Stock: 0, Short: 10")
			return []

		with (
			patch.object(packing_grn, "is_dynamic_packing_grn", return_value=False),
			patch.object(packing_grn, "_allocate_consumed_garments", return_value=[]),
			patch.object(
				packing_grn,
				"get_loose_piece_shortages",
				return_value=["VEST-Loose Piece-M - Need: 5, Stock: 0, Short: 5"],
			),
			patch.object(packing_grn, "_allocate_consumed_accessories", side_effect=accessories),
			self.assertRaises(frappe.ValidationError) as raised,
		):
			packing_grn._calculate_packing_inputs(frappe._dict(), frappe._dict(), frappe._dict())
		message = str(raised.exception)
		self.assertIn("VEST-Loose Piece-M - Need: 5", message)
		self.assertIn("BUTTON - Need: 10", message)

	def test_allocation_collects_missing_inputs_and_shortages_when_given_a_list(self):
		problems = []
		with (
			patch.object(fabric_grn, "_work_order_input_sources", return_value=[]),
			patch.object(fabric_grn, "_matching_input_sources", return_value=[]),
			patch.object(fabric_grn, "get_supplier_input_shortages", return_value=["TAG short"]),
			patch("yrp.stock.utils.get_conversion_factor", return_value={"conversion_factor": 1}),
		):
			plan = fabric_grn._allocate_to_work_order_deliverables(
				[{"item_variant": "CARTON", "qty": 1, "uom": "Nos"}],
				frappe._dict(name="WO-1"),
				frappe._dict(flags=frappe._dict()),
				problems=problems,
			)
		self.assertEqual(plan, [])
		self.assertEqual(len(problems), 2)
		self.assertIn("CARTON", problems[0])
		self.assertEqual(problems[1], "TAG short")


class TestFinishingDraftLocationReuse(IntegrationTestCase):
	def setUp(self):
		frappe.set_user("Administrator")
		self.addCleanup(frappe.db.rollback)
		self.received_type = frappe.db.get_single_value("YRP Stock Settings", "default_received_type")
		target = self._find_open_finishing_plan()
		if not target:
			self.skipTest("No open non-dynamic Finishing Plan is available")
		self.plan, self.work_order, self.ipd, self.colour, self.size, self.deliverable_variant = target

	def _find_open_finishing_plan(self):
		for name in frappe.get_all(
			"SD YRP Finishing Plan",
			filters={"docstatus": ["<", 2], "fp_status": ["not in", ["Auto Closed", "OCR Completed"]]},
			pluck="name",
			order_by="creation desc",
			limit=30,
		):
			plan = frappe.get_doc("SD YRP Finishing Plan", name)
			if not plan.work_order or not plan.production_detail:
				continue
			wo = frappe.get_doc("YRP Work Order", plan.work_order)
			if wo.docstatus != 1 or wo.open_status != "Open" or not wo.deliverables or not wo.receivables:
				continue
			ipd = frappe.get_cached_doc("YRP Item Production Detail", plan.production_detail)
			if ipd.based_on_other_attribute_mapping or ipd.is_set_item or not flt(ipd.packing_combo):
				continue
			if drafts.get_draft_delivery_challan(wo.name, plan.lot) or drafts.get_draft_grn(wo.name, plan.lot):
				continue
			matrix = views.build_plan_views(plan)["finishing_qty"]["data"]
			size_attr = ipd.primary_item_attribute
			colour_attr = ipd.packing_attribute
			receivable_sizes = {
				attribute_value(get_variant_attr_details(r.item_variant).get(size_attr))
				for r in wo.receivables
			}
			for d in wo.deliverables:
				attrs = get_variant_attr_details(d.item_variant)
				colour = attribute_value(attrs.get(colour_attr))
				size = attribute_value(attrs.get(size_attr))
				if colour in matrix and size in (matrix[colour].get("values") or {}) and size in receivable_sizes:
					return plan, wo, ipd, colour, size, d.item_variant
		return None

	def _make_location(self, label):
		supplier_payload = {
			"doctype": "Supplier",
			"supplier_name": f"_Test Finishing Draft {label} {frappe.generate_hash(length=6)}",
			"supplier_type": "Company",
			"gst_category": "Unregistered",
			"is_company_location": 0,
		}
		if frappe.get_meta("Supplier").has_field("deparments"):
			department = frappe.db.get_value("Department", {}, "name")
			if department:
				supplier_payload["deparments"] = [{"department": department}]
		supplier = frappe.get_doc(supplier_payload).insert(ignore_permissions=True)
		warehouse = _get_warehouse_for_supplier(supplier.name)
		self.assertTrue(warehouse, f"Expected a single warehouse for test supplier {supplier.name}")
		address = frappe.get_doc(
			{
				"doctype": "Address",
				"address_title": supplier.supplier_name,
				"address_type": "Billing",
				"address_line1": f"{label} Street",
				"city": "Tirupur",
				"state": "Tamil Nadu",
				"country": "India",
				"pincode": "641602",
				"gst_category": "Unregistered",
				"is_primary_address": 1,
				"links": [{"link_doctype": "Supplier", "link_name": supplier.name}],
			}
		).insert(ignore_permissions=True)
		return supplier.name, supplier.supplier_name, warehouse, address.name

	def _receive_stock(self, variant, warehouse, qty, rate=10):
		entry = frappe.get_doc(
			{
				"doctype": "YRP Stock Entry",
				"purpose": "Material Receipt",
				"to_warehouse": warehouse,
				"posting_date": today(),
				"posting_time": nowtime(),
				"items": [
					{
						"item": variant,
						"qty": qty,
						"rate": rate,
						"allow_zero_valuation_rate": 1,
						"lot": self.plan.lot,
						"received_type": self.received_type,
					}
				],
			}
		).insert(ignore_permissions=True)
		entry.submit()

	def _dc_payload(self, qty):
		matrix = views.build_plan_views(self.plan)["finishing_qty"]
		for colour, row in (matrix.get("data") or {}).items():
			row["check_value"] = colour == self.colour
			for size, cell in (row.get("values") or {}).items():
				cell["balance_dc"] = qty if (colour == self.colour and size == self.size) else 0
		return {
			"selected_type": "balance",
			"items": {"data": matrix},
		}

	def _stock_packing_inputs(self, warehouse, boxes):
		pieces = flt(self.ipd.packing_combo) * flt(boxes)
		packing_doc = frappe._dict(
			doctype="YRP Delivery Challan",
			includes_packing=1,
			production_detail=self.plan.production_detail,
		)
		loose_variant = get_loose_piece_stock_variant(packing_doc, self.deliverable_variant)
		self._receive_stock(loose_variant, warehouse, pieces)
		for row in self.work_order.deliverables:
			if row.item_variant != self.deliverable_variant and flt(row.qty) > 0:
				self._receive_stock(row.item_variant, warehouse, max(flt(row.qty), pieces))

	def test_reused_dc_draft_follows_new_from_location_warehouse_and_submits(self):
		loc_a, name_a, wh_a, addr_a = self._make_location("DC-A")
		loc_b, name_b, wh_b, addr_b = self._make_location("DC-B")
		self._receive_stock(self.deliverable_variant, wh_b, 5)
		wo_warehouse = _get_warehouse_for_supplier(self.work_order.supplier)
		wo_supplier_name = frappe.db.get_value("Supplier", self.work_order.supplier, "supplier_name")
		wo_supplier_address = get_primary_address(self.work_order.supplier)

		savepoint = "test_finishing_dc_draft"
		with patch.object(drafts.frappe.db, "commit", side_effect=lambda: frappe.db.savepoint(savepoint)):
			with self.assertRaises(frappe.ValidationError):
				transactions.create_delivery_challan(
					self._dc_payload(1),
					self.plan.item,
					self.plan.work_order,
					self.plan.lot,
					loc_a,
					"NA",
					self.plan.name,
					today(),
				)
			frappe.db.rollback(save_point=savepoint)

			draft = drafts.get_draft_delivery_challan(self.plan.work_order, self.plan.lot)
			self.assertIsNotNone(draft)
			self.assertEqual(draft.docstatus, 0)
			self.assertEqual(draft.from_location, loc_a)
			self.assertEqual(draft.from_warehouse, wh_a)
			self.assertEqual(draft.from_location_name, name_a)
			self.assertEqual(draft.from_address, addr_a)

			submitted_name = transactions.create_delivery_challan(
				self._dc_payload(1),
				self.plan.item,
				self.plan.work_order,
				self.plan.lot,
				loc_b,
				"NA",
				self.plan.name,
				today(),
			)

		self.assertEqual(submitted_name, draft.name)
		dc = frappe.get_doc("YRP Delivery Challan", submitted_name)
		self.assertEqual(dc.docstatus, 1)
		self.assertEqual(dc.from_location, loc_b)
		self.assertEqual(dc.from_warehouse, wh_b)
		self.assertEqual(dc.from_location_name, name_b)
		self.assertEqual(dc.from_address, addr_b)
		self.assertEqual(dc.to_warehouse, wo_warehouse)
		self.assertEqual(dc.supplier, self.work_order.supplier)
		self.assertEqual(dc.supplier_name, wo_supplier_name)
		self.assertEqual(dc.supplier_address, wo_supplier_address)
		self.assertFalse(dc.from_address_details)
		outgoing_warehouses = frappe.get_all(
			"YRP Stock Ledger Entry",
			filters={"voucher_type": "YRP Delivery Challan", "voucher_no": dc.name, "qty": ["<", 0], "is_cancelled": 0},
			pluck="warehouse",
		)
		self.assertEqual(outgoing_warehouses, [wh_b])

	def test_reused_grn_draft_follows_new_delivery_location_warehouse_and_submits(self):
		loc_a, name_a, wh_a, addr_a = self._make_location("GRN-A")
		loc_b, name_b, wh_b, addr_b = self._make_location("GRN-B")
		wo_warehouse = _get_warehouse_for_supplier(self.work_order.supplier)
		wo_supplier_name = frappe.db.get_value("Supplier", self.work_order.supplier, "supplier_name")
		self._stock_packing_inputs(wo_warehouse, boxes=1)

		savepoint = "test_finishing_grn_draft"
		process_cost_guard = (
			nullcontext()
			if frappe.db.has_column("YRP Work Order", "sd_process_cost_pending")
			else patch("essdee_yrp.cutting.compacting.process_cost.validate_grn_process_cost")
		)
		with (
			process_cost_guard,
			patch.object(drafts.frappe.db, "commit", side_effect=lambda: frappe.db.savepoint(savepoint)),
		):
			with self.assertRaises(frappe.ValidationError):
				transactions.create_grn(
					work_order=self.plan.work_order,
					lot=self.plan.lot,
					item_name=self.plan.item,
					data={self.size: 99999},
					delivery_location=loc_a,
					actual_date=today(),
				)
			frappe.db.rollback(save_point=savepoint)

			draft = drafts.get_draft_grn(self.plan.work_order, self.plan.lot)
			self.assertIsNotNone(draft)
			self.assertEqual(draft.docstatus, 0)
			self.assertEqual(draft.delivery_location, loc_a)
			self.assertEqual(draft.to_warehouse, wh_a)
			self.assertEqual(draft.delivery_location_name, name_a)
			self.assertEqual(draft.delivery_address, addr_a)

			submitted_name = transactions.create_grn(
				work_order=self.plan.work_order,
				lot=self.plan.lot,
				item_name=self.plan.item,
				data={self.size: 1},
				delivery_location=loc_b,
				actual_date=today(),
			)

		self.assertEqual(submitted_name, draft.name)
		grn = frappe.get_doc("YRP Goods Received Note", submitted_name)
		self.assertEqual(grn.docstatus, 1)
		self.assertEqual(grn.delivery_location, loc_b)
		self.assertEqual(grn.to_warehouse, wh_b)
		self.assertEqual(grn.delivery_location_name, name_b)
		self.assertEqual(grn.delivery_address, addr_b)
		self.assertEqual(grn.from_warehouse, wo_warehouse)
		self.assertEqual(grn.supplier, self.work_order.supplier)
		self.assertEqual(grn.supplier_name, wo_supplier_name)
		self.assertEqual(grn.supplier_address, self.work_order.supplier_address)
		self.assertFalse(grn.delivery_address_display)
		incoming_warehouses = frappe.get_all(
			"YRP Stock Ledger Entry",
			filters={
				"voucher_type": "YRP Goods Received Note",
				"voucher_no": grn.name,
				"qty": [">", 0],
				"is_cancelled": 0,
			},
			pluck="warehouse",
		)
		self.assertEqual(incoming_warehouses, [wh_b])
