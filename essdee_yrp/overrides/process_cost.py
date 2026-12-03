import frappe
from frappe import _
from frappe.utils import add_days, format_date, getdate
from yrp.yrp.doctype.yrp_process_cost.yrp_process_cost import YRPProcessCost

from essdee_yrp.process_cost import get_approved_filters

DOCTYPE = "YRP Process Cost"


class EssdeeProcessCost(YRPProcessCost):
	"""A lot-less cost only ends or blocks other lot-less costs, like a Lot cost within its Lot."""

	def before_submit(self):
		if self.get("lot"):
			return super().before_submit()
		self.approved_by = frappe.session.user
		from_date = getdate(self.from_date)
		for name in frappe.get_list(
			DOCTYPE, filters=self.get_lotless_overlap_filters(), pluck="name", order_by="from_date asc"
		):
			self.end_or_block_overlap(frappe.get_doc(DOCTYPE, name), from_date)

	def get_lotless_overlap_filters(self):
		filters = [
			["item", "=", self.item],
			["process_name", "=", self.process_name],
			["name", "!=", self.name],
			["is_expired", "=", 0],
			["is_rework", "=", self.is_rework],
			["lot", "is", "not set"],
			*get_approved_filters(),
		]
		if self.supplier:
			filters.append(["supplier", "=", self.supplier])
		return filters

	def end_or_block_overlap(self, other, from_date):
		if other.from_date == from_date:
			frappe.throw(
				_(
					"A Process Cost was found with the same From Date. Please expire it before submitting this one."
				)
			)
		if other.from_date > from_date:
			if not self.to_date or getdate(self.to_date) >= other.from_date:
				frappe.throw(
					_(
						"An updated Process Cost for the same Item and Supplier exists from {0}. "
						"Please set To Date less than that date or cancel the next one."
					).format(format_date(other.from_date))
				)
			return
		other.to_date = add_days(from_date, -1)
		other.save()
