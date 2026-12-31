# Copyright (c) 2026, Essdee and contributors
# For license information, please see license.txt

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import cint

DAY_FIELDS = ("update_last_n_dates", "update_future_n_dates", "revising_days_limit")
CUTTING_CALENDAR_FIELDS = {
	"Machine": ("cutting_holiday_list", "machine_cutting_work_station"),
	"Manual": ("cutting_holiday_list", "manual_cutting_work_station"),
}


class SDYRPTandASettings(Document):
	def validate(self):
		for fieldname in DAY_FIELDS:
			if cint(self.get(fieldname)) < 0:
				frappe.throw(_("{0} cannot be negative.").format(_(self.meta.get_label(fieldname))))

	def on_update(self):
		"""Reschedule the cutting types whose holidays changed."""
		from essdee_yrp.cutting_allocation.allocation import schedule_cutting_type

		for cutting_type, fields in CUTTING_CALENDAR_FIELDS.items():
			if any(self.has_value_changed(field) for field in fields):
				schedule_cutting_type(cutting_type)


TandASettings = SDYRPTandASettings
