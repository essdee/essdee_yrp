import frappe
from frappe.model.workflow import apply_workflow, get_workflow
from frappe.tests import IntegrationTestCase

from essdee_yrp.bulk_work_order.preview import get_bulk_lot_work_order, preview_lot
from essdee_yrp.bulk_work_order.prints import get_bulk_challan_print
from essdee_yrp.bulk_work_order.process_cost import get_process_cost_actions
from essdee_yrp.bulk_work_order.web import get_new_process_cost_actions
from essdee_yrp.essdee_yrp.doctype.sd_yrp_bulk_work_order.test_sd_yrp_bulk_work_order import (
	GARMENT_LOTS,
	GARMENT_PROCESS,
	SOURCE_LOCATION,
	draft_process_cost,
	garment_header,
	make_bulk,
	normal_garment_result,
	receive_stock,
	stock_rows,
)
from essdee_yrp.merch.process_cost_workspace import execute_process_cost_command

APPROVER = "bulk-wo-approver@example.com"
SENDER = "bulk-wo-sender@example.com"
PREVIEW_TRACES = ("YRP Work Order", "YRP Repost Item Valuation", "Version", "YRP Work Order Deliverables")
YARN_BULK = "YRP-BWO-2026-00001"
PRINT_FORMATS = ("Essdee Bulk WO Deliverables", "Essdee Bulk WO Receivables")


class TestSDYRPBulkWorkOrderActions(IntegrationTestCase):
	"""Preview, Process Cost approval and prints from a Bulk Work Order."""

	def setUp(self):
		if any(not frappe.db.exists("SD YRP Lot", lot) for lot in GARMENT_LOTS):
			self.skipTest("Local migration data is unavailable")
		frappe.set_user("Administrator")

	def tearDown(self):
		frappe.set_user("Administrator")
		frappe.db.rollback()

	def test_preview_equals_submit_and_leaves_no_records(self):
		oracle = {lot: normal_garment_result(lot) for lot in GARMENT_LOTS}
		for result in oracle.values():
			receive_stock(result["deliverables"], result["stock_rows"])
		header = {**garment_header(), "supplier_document_no": "SUP-DOC-1", "comments": "Pack by size"}
		bulk = make_bulk(header, [(lot, oracle[lot]["calc_input"]) for lot in GARMENT_LOTS])
		before = trace_counts()

		previews = {row.lot: get_bulk_lot_work_order(bulk, row) for row in bulk.lots}
		details = preview_lot(bulk.name, bulk.lots[0].name)
		for print_format in PRINT_FORMATS:
			self.assertIn(
				GARMENT_LOTS[1], frappe.get_print(bulk.doctype, bulk.name, print_format=print_format)
			)

		self.assertEqual(trace_counts(), before)
		self.assertIsNone(details["work_order"])
		self.assertTrue(details["deliverable_details"] and details["receivable_details"])
		bulk.submit()
		bulk.reload()
		for row in bulk.lots:
			work_order = frappe.get_doc("YRP Work Order", row.work_order)
			self.assertEqual(stock_rows(previews[row.lot].deliverables), stock_rows(work_order.deliverables))
			self.assertEqual(stock_rows(previews[row.lot].receivables), stock_rows(work_order.receivables))
		self.assertEqual(preview_lot(bulk.name, bulk.lots[0].name)["work_order"], bulk.lots[0].work_order)

		challan_print = frappe.get_print(
			bulk.doctype, bulk.name, print_format="Essdee Bulk WO Delivery Challans"
		)
		attributes = get_bulk_challan_print(bulk)["attributes"]
		self.assertTrue(attributes)
		for attribute in attributes:
			self.assertIn(f"<td>{attribute}</td>", challan_print)
		for row in bulk.lots:
			self.assertIn(row.lot, challan_print)
		self.assertIn("SUP-DOC-1", challan_print)
		self.assertIn("Pack by size", challan_print)
		for header in ("DC No", "WO No", "Size / Dia", "Stage / Panel"):
			self.assertNotIn(header, challan_print)
		for print_format in PRINT_FORMATS:
			self.assertIn(
				bulk.lots[0].work_order, frappe.get_print(bulk.doctype, bulk.name, print_format=print_format)
			)

	def test_yarn_challan_print_shows_only_filled_attribute_columns(self):
		if not frappe.db.exists("SD YRP Bulk Work Order", YARN_BULK):
			self.skipTest("Local yarn Bulk Work Order is unavailable")
		challan_print = frappe.get_print(
			"SD YRP Bulk Work Order", YARN_BULK, print_format="Essdee Bulk WO Delivery Challans"
		)

		self.assertIn("<td>Colour</td>", challan_print)
		for header in ("DC No", "WO No", "Size", "Dia", "Panel", "Stage", "Secondary Qty"):
			self.assertNotIn(f"<td>{header}", challan_print)

	def test_approver_approves_a_pending_cost_from_the_bulk_row(self):
		bulk, process_cost = pending_bulk_row()
		make_user(APPROVER, ("Merch User", "Merch Manager"))

		frappe.set_user(APPROVER)
		actions = get_process_cost_actions([process_cost])[process_cost]
		self.assertEqual([action["actions"] for action in actions], [["Approve"]])
		execute_process_cost_command(process_cost, "Approve", modified(process_cost))
		frappe.set_user("Administrator")

		bulk.save()
		self.assertEqual(
			(bulk.lots[0].process_cost, bulk.lots[0].process_cost_status), (process_cost, "Approved")
		)

	def test_user_without_the_approver_role_gets_no_approve_action_and_is_refused(self):
		_bulk, process_cost = pending_bulk_row()
		make_user(SENDER, ("Merch User",))

		frappe.set_user(SENDER)
		self.assertEqual(get_process_cost_actions([process_cost])[process_cost], [])
		with self.assertRaises(frappe.PermissionError):
			execute_process_cost_command(process_cost, "Approve", modified(process_cost))

	def test_draft_cost_offers_send_and_one_click_approve(self):
		bulk = make_bulk({**garment_header(), "supplier": SOURCE_LOCATION}, [(GARMENT_LOTS[0], None)])
		process_cost = draft_process_cost(bulk.lots[0], GARMENT_PROCESS, SOURCE_LOCATION)
		make_user(APPROVER, ("Merch User", "Merch Manager"))
		make_user(SENDER, ("Merch User",))

		frappe.set_user(SENDER)
		self.assertEqual(
			[action["actions"] for action in get_process_cost_actions([process_cost])[process_cost]],
			[["Submit"]],
		)
		frappe.set_user(APPROVER)
		actions = get_process_cost_actions([process_cost])[process_cost]
		self.assertEqual([action["actions"] for action in actions], [["Submit"], ["Submit", "Approve"]])
		for action in actions[-1]["actions"]:
			execute_process_cost_command(process_cost, action, modified(process_cost))
		self.assertEqual(frappe.db.get_value("YRP Process Cost", process_cost, "workflow_state"), "Approved")

	def test_new_cost_offers_save_and_approve_only_to_an_approver(self):
		values = {"process_name": GARMENT_PROCESS, "supplier": SOURCE_LOCATION, "lot": GARMENT_LOTS[0]}
		make_user(APPROVER, ("Merch User", "Merch Manager"))
		make_user(SENDER, ("Merch User",))
		self_approval = frappe.db.exists(
			"Workflow Transition",
			{"parent": get_workflow("YRP Process Cost").name, "next_state": "Approved", "allow_self_approval": 1},
		)

		frappe.set_user(SENDER)
		self.assertNotIn("Approve", labels(get_new_process_cost_actions(values)))
		frappe.set_user(APPROVER)
		self.assertEqual("Approve" in labels(get_new_process_cost_actions(values)), bool(self_approval))


def labels(actions):
	return [action["label"] for action in actions]


def trace_counts():
	return {doctype: frappe.db.count(doctype) for doctype in PREVIEW_TRACES}


def pending_bulk_row():
	bulk = make_bulk({**garment_header(), "supplier": SOURCE_LOCATION}, [(GARMENT_LOTS[0], None)])
	process_cost = draft_process_cost(bulk.lots[0], GARMENT_PROCESS, SOURCE_LOCATION)
	apply_workflow(frappe.get_doc("YRP Process Cost", process_cost), "Submit")
	bulk.save()
	return bulk, process_cost


def modified(process_cost):
	return str(frappe.db.get_value("YRP Process Cost", process_cost, "modified"))


def make_user(email, roles):
	if frappe.db.exists("User", email):
		frappe.get_doc("User", email).delete(ignore_permissions=True, force=True)
	frappe.get_doc(
		{
			"doctype": "User",
			"email": email,
			"first_name": "Bulk WO",
			"send_welcome_email": 0,
			"roles": [{"role": role} for role in roles],
		}
	).insert(ignore_permissions=True)
