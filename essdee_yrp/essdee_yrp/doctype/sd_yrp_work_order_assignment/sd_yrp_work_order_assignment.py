import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import flt

from essdee_yrp.wo_assignment import grid
from essdee_yrp.wo_assignment.work_orders import get_status


class SDYRPWorkOrderAssignment(Document):
	"""Lot colour × dia (or colour × size) cells given to one Supplier for one Process, tracked to Work Orders."""

	def validate(self):
		self.calc_kind = grid.get_calc_kind(self.process_name)
		self.uom = grid.get_uom(self.calc_kind)
		self.set_lot_rows()
		for line in self.lots:
			self.set_line_cells(line)
			if flt(line.rate) <= 0:
				frappe.throw(_("Lot {0} ({1}): enter a Rate.").format(line.lot, line.item))
			line.line_status = grid.OPEN
		self.total_quantity = flt(sum(flt(line.quantity) for line in self.lots), 3)
		self.status = get_status(self)

	def set_lot_rows(self):
		if not self.lots:
			frappe.throw(_("Add at least one Lot."))
		lines = {}
		for line in self.lots:
			key = (line.lot, line.production_detail)
			if key in lines:
				frappe.throw(
					_("Row {0}: Lot {1} with {2} is already in the table.").format(
						line.idx, line.lot, line.production_detail
					)
				)
			lines[key] = line
		for item in self.items:
			line = lines.get((item.lot, item.production_detail))
			if not line:
				frappe.throw(
					_("Cell row {0}: Lot {1} / {2} is not in the Lots table.").format(
						item.idx, item.lot, item.production_detail
					)
				)
			item.lot_row = line.name

	def set_line_cells(self, line):
		"""Each assigned cell keeps the quantity the user entered; a cell with nothing left fails."""
		if self.docstatus == 1:
			frappe.db.get_value("SD YRP Lot", line.lot, "name", for_update=True)
		fabric = grid.get_production_detail_grid(
			line.lot, self.process_name, line.production_detail, self.name
		)
		line.item = fabric["item"]
		cells = {cell["key"]: cell for cell in fabric["cells"]}
		items = [item for item in self.items if item.lot_row == line.name]
		if not items:
			frappe.throw(_("Lot {0} ({1}): select at least one cell.").format(line.lot, line.item))
		seen = set()
		for item in items:
			key = grid.cell_key(item.as_dict())
			cell = cells.get(key)
			label = _("Lot {0} {1} {2}").format(line.lot, item.colour or "", item.dia or item.size or "")
			if not cell or key in seen:
				frappe.throw(_("{0} is not an assignable cell of {1}.").format(label, line.item))
			if cell["taken"]:
				frappe.throw(
					_("{0} is already taken by {1}.").format(label, cell["taken_by"] or _("a Work Order"))
				)
			if flt(item.quantity) <= 0:
				frappe.throw(_("{0}: enter a quantity.").format(label))
			seen.add(key)
			item.update({**grid.cell_fields(cell), "item": line.item, "quantity": flt(item.quantity, 3)})
		line.quantity = flt(sum(flt(item.quantity) for item in items), 3)

	def on_submit(self):
		self.add_comment("Info", _("Submitted by {0}").format(frappe.utils.get_fullname()))

	def before_cancel(self):
		if any(line.line_status != grid.OPEN for line in self.lots):
			frappe.throw(
				_("Cancel is allowed only while every lot is Open. Cancel or delete its Work Orders first.")
			)

	def on_cancel(self):
		self.db_set("status", "Cancelled")
		self.add_comment("Info", _("Cancelled by {0}").format(frappe.utils.get_fullname()))
