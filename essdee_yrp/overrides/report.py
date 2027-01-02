"""Heavy reports run only in a background worker, whichever API or screen asks for them."""

import json

import frappe
from frappe import _
from frappe.core.doctype.prepared_report.prepared_report import (
	make_prepared_report,
	process_filters_for_prepared_report,
)
from frappe.desk.query_report import get_user_facing_error
from frappe.utils import add_to_date, cint, now_datetime
from yrp.yrp_partner.customer_access import is_customer_report_user, is_partner_user

BACKGROUND_REPORTS = frozenset(
	{
		"Accounts Payable",
		"Accounts Receivable",
		"Accounts Receivable Summary",
		"SD YRP Purchase Audit Report",
		"SD YRP Purchase Order Itemwise",
	}
)
RESULT_MAX_AGE_HOURS = 1
ERROR_MAX_AGE_MINUTES = 5
FAILED_STATUSES = ("Error", "Failed")
RESULT_KEYS = ("columns", "result", "message", "chart", "report_summary", "skip_total_row")


class BackgroundReportMixin:
	def execute_script_report(self, filters):
		if not self.must_run_in_background:
			return super().execute_script_report(filters)
		return self.get_prepared_result(dict(filters or {}))

	@property
	def must_run_in_background(self) -> bool:
		"""A web request only; partners cannot read a Prepared Report, so theirs stay live."""
		return bool(
			self.name in BACKGROUND_REPORTS
			and self.prepared_report
			and getattr(frappe.local, "request", None)
			and not is_partner_user()
			and not is_customer_report_user()
		)

	def get_prepared_result(self, filters) -> list:
		"""The requested or latest recent result; queues a new run and stops when there is none."""
		requested = filters.pop("prepared_report_name", None)
		run = self.get_requested_run(requested) if requested else self.get_recent_run(filters)
		if not run:
			make_prepared_report(self.name, filters)
			# The error below rolls back, and a GET request never commits.
			frappe.db.commit()
		if run and run.status == "Completed":
			return self.read_prepared_result(run)
		if run and run.status in FAILED_STATUSES:
			frappe.throw(get_user_facing_error(run.error_message) or _("Report {0} failed.").format(self.name))
		frappe.throw(
			_("{0} is being prepared in the background. Run it again in a minute.").format(self.name),
			title=_("Report is being prepared"),
		)

	def get_requested_run(self, name):
		run = frappe.get_doc("Prepared Report", name)
		if run.owner != frappe.session.user:
			run.check_permission("read")
		if run.report_name != self.name:
			frappe.throw(_("{0} is not a result of {1}.").format(name, self.name))
		return run

	def get_recent_run(self, filters):
		name = frappe.db.get_value(
			"Prepared Report",
			{
				"report_name": self.name,
				"owner": frappe.session.user,
				"filters": process_filters_for_prepared_report(filters),
				"status": ("!=", "Cancelled"),
				"creation": (">", add_to_date(now_datetime(), hours=-RESULT_MAX_AGE_HOURS)),
			},
			order_by="creation desc",
		)
		run = frappe.get_doc("Prepared Report", name) if name else None
		if run and run.status in FAILED_STATUSES and run.creation < add_to_date(now_datetime(), minutes=-ERROR_MAX_AGE_MINUTES):
			return None
		return run

	def read_prepared_result(self, run) -> list:
		data = json.loads(run.get_prepared_data())
		if cint(self.add_total_row) and data.get("result") and not cint(data.get("skip_total_row")):
			data["result"].pop()  # the caller adds the total row again
		return [data.get(key) for key in RESULT_KEYS]
