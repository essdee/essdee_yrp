import frappe
from frappe import _
from frappe.model.document import Document
from yrp.yrp.doctype.yrp_delivery_challan.yrp_delivery_challan import _get_warehouse_for_supplier

from essdee_yrp import bulk_work_order
from essdee_yrp.api.work_order import _get_work_order_selection_context
from essdee_yrp.bulk_work_order.preview import get_bulk_lot_work_order
from essdee_yrp.cutting.movement import get_location_address
from essdee_yrp.wo_assignment import work_orders as assignment_work_orders

STATUS_BY_DOCSTATUS = {0: "Draft", 1: "Submitted", 2: "Cancelled"}


class SDYRPBulkWorkOrder(Document):
	"""Many Work Orders and Delivery Challans for one Supplier and Process."""

	def before_validate(self):
		self.set_source_defaults()
		self.clear_stale_calculations()
		options_by_lot = {}
		for row in self.lots:
			if not row.lot or not self.process_name:
				continue
			self.set_row_selection(row, options_by_lot)
			self.set_row_calculation(row)
			self.set_row_process_cost(row)

	def validate(self):
		self.validate_unique_lots()
		self.status = STATUS_BY_DOCSTATUS[self.docstatus]
		self.total_lots = len(self.lots)

	def before_submit(self):
		issues = bulk_work_order.get_submit_issues(self)
		if issues:
			frappe.throw(issues, as_list=True, title=_("Bulk Work Order is not ready to submit"))

	def on_update(self):
		assignment_work_orders.sync_bulk_lines(self)

	def on_submit(self):
		assignment_work_orders.link_bulk_rows(self)
		bulk_work_order.create_documents(self)

	def before_print(self, settings=None):
		"""Prints render sandboxed (read-only SQL), so previews are calculated before rendering."""
		self.keep_print_row(frappe.form_dict.get("row"))
		self.print_work_orders = {row.name: get_bulk_lot_work_order(self, row) for row in self.lots}

	def keep_print_row(self, row_name):
		"""A `row` print request renders only that lot."""
		if not row_name:
			return
		rows = [row for row in self.lots if row.name == row_name]
		if not rows:
			frappe.throw(_("Row {0} is not in Bulk Work Order {1}.").format(row_name, self.name))
		self.lots = rows

	def before_cancel(self):
		self.status = STATUS_BY_DOCSTATUS[2]

	def on_cancel(self):
		bulk_work_order.cancel_documents(self)
		assignment_work_orders.release_bulk_lines(self)

	def on_trash(self):
		assignment_work_orders.release_bulk_lines(self)

	def set_source_defaults(self):
		if self.supplier:
			self.supplier_address = get_location_address(self.supplier, self.supplier_address)
		if self.source_location:
			self.source_address = get_location_address(self.source_location, self.source_address)
			self.source_warehouse = self.source_warehouse or _get_warehouse_for_supplier(self.source_location)

	def clear_stale_calculations(self):
		"""A changed Supplier, Process, Lot or Item Production Detail invalidates the stored input."""
		before = self.get_doc_before_save()
		if not before:
			return
		header_changed = before.process_name != self.process_name or before.supplier != self.supplier
		rows_before = {row.name: row for row in before.lots}
		for row in self.lots:
			previous = rows_before.get(row.name)
			if header_changed or (previous and previous.lot != row.lot):
				clear_calculation(row)

	def set_row_selection(self, row, options_by_lot):
		key = (row.lot, self.process_name)
		if key not in options_by_lot:
			options_by_lot[key] = _get_work_order_selection_context(row.lot, self.process_name)["options"]
		options = options_by_lot[key]
		if any(o["item"] == row.item and o["production_detail"] == row.production_detail for o in options):
			return
		if len(options) != 1:
			frappe.throw(
				_("Row {0}: Lot {1} has {2} Item / Item Production Detail choices for Process {3}.").format(
					row.idx, row.lot, len(options), self.process_name
				)
			)
		if row.production_detail:
			clear_calculation(row)
		row.item, row.production_detail = options[0]["item"], options[0]["production_detail"]

	def set_row_calculation(self, row):
		row.calc_input = row.calc_input or None
		row.calc_kind = bulk_work_order.get_calculation_kind(row.lot, self.process_name)
		row.calc_summary = bulk_work_order.get_calculation_summary(row.calc_kind, row.calc_input)
		row.planned_quantity = bulk_work_order.get_calculation_totals(row.calc_kind, row.calc_input)[1]

	def set_row_process_cost(self, row):
		work_order = bulk_work_order.new_work_order(self, row)
		row.process_cost, row.process_cost_status = bulk_work_order.get_process_cost_state(work_order)

	def validate_unique_lots(self):
		seen = set()
		for row in self.lots:
			key = (row.lot, row.production_detail)
			if key in seen:
				frappe.throw(
					_("Row {0}: Lot {1} with Item Production Detail {2} is already in the table.").format(
						row.idx, row.lot, row.production_detail
					)
				)
			seen.add(key)


def clear_calculation(row):
	row.calc_input = None
	row.calc_summary = None
	row.planned_quantity = 0


BulkWorkOrder = SDYRPBulkWorkOrder
