# Copyright (c) 2026, Essdee and contributors
# For license information, please see license.txt

from frappe.model.document import Document

from essdee_yrp.finishing_allocation.allocation import apply_schedule, validate_rows
from essdee_yrp.finishing_allocation.time_and_action_dates import sync_allocation, sync_time_and_actions


class SDYRPFinishingAllocation(Document):
	"""One finishing unit's ordered lots; row order is the priority and every date is computed on save and the T&A follows its End."""

	def validate(self):
		validate_rows(self)
		apply_schedule(self)

	def on_update(self):
		sync_allocation(self)

	def after_delete(self):
		sync_time_and_actions({row.lot for row in self.rows})
