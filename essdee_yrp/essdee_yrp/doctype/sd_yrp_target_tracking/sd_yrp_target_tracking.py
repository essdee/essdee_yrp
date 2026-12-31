from __future__ import annotations

import frappe
from frappe import _
from frappe.model.document import Document
from frappe.utils import cint, cstr, flt, getdate

TARGET_TRACKING_DEPARTMENTS = (
	"Auto Cutting",
	"Manual Cutting",
	"Hand Cutting",
	"Finishing",
	"Packing",
	"Sewing Line 1",
	"Sewing Line 2",
	"Sewing Line 3",
	"Sewing Line 4",
	"Sewing Line 5",
)


class SDYRPTargetTracking(Document):
	def validate(self):
		self.target_date = getdate(self.target_date)
		self.department = cstr(self.department).strip()
		self.style = cstr(self.style).strip()
		self.reason = cstr(self.reason).strip()
		self.styles_list = cstr(self.styles_list).strip()
		if self.style:
			frappe.throw(_("Planned Target must be entered for the whole department, not per style."))
		if self.department not in TARGET_TRACKING_DEPARTMENTS:
			frappe.throw(_("Invalid Target Tracking department: {0}").format(self.department))
		if flt(self.planned_target) < 0:
			frappe.throw(_("Planned Target cannot be negative."))
		self.planned_target = flt(self.planned_target)
		if self.planned_target > 0:
			self.has_planned_target = 1
		planned = round(self.planned_target, 2) if cint(self.has_planned_target) else 0.0
		achieved = round(flt(self.achieved_target), 2)
		self.achieved_target = achieved
		self.diff = round(achieved - planned, 2)
		if planned > 0:
			self.achieved_pct = round((achieved / planned) * 100.0, 1)
			self.has_achieved_pct = 1
		else:
			self.achieved_pct = 0.0
			self.has_achieved_pct = 0
		existing = frappe.db.get_value(
			"SD YRP Target Tracking",
			{
				"target_date": self.target_date,
				"department": self.department,
				"style": self.style,
				"name": ["!=", self.name or ""],
			},
			"name",
		)
		if existing:
			frappe.throw(
				_("Target Tracking entry already exists for {0} · {1}.").format(
					frappe.utils.formatdate(self.target_date, "dd-MM-yyyy"),
					self.department,
				)
			)

	def on_update(self):
		self._expire_cached_range_jobs()

	def on_trash(self):
		self._expire_cached_range_jobs()

	def _expire_cached_range_jobs(self):
		from essdee_yrp.planning.reports.target_tracking import _expire_range_report_jobs

		_expire_range_report_jobs()


def on_doctype_update():
	"""Enforce one Target Tracking row per (target_date, department, style) at the database level."""

	frappe.db.sql("UPDATE `tabSD YRP Target Tracking` SET style = '' WHERE style IS NULL")
	frappe.db.add_unique(
		"SD YRP Target Tracking",
		["target_date", "department", "style"],
		constraint_name="uniq_target_date_department_style",
	)
