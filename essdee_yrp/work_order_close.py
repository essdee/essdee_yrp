"""Essdee entry point of the yrp Work Order close."""

import frappe
from frappe import _
from yrp.stock import work_order_close
from yrp.stock.work_order_close import (
	QTY_TOLERANCE,
	_validate_internal_transfers_complete,
	get_work_order_output_allocations,
	has_close_valuation,
	post_close_valuation,
)

SD_CLOSE_REASONS = (
	"NA",
	"Cutting Shortage",
	"Printing Shortage",
	"Sewing Shortage",
	"Sewing Missing",
	"Others",
)


@frappe.whitelist()
def close_work_order(
	work_order,
	sd_close_reason=None,
	close_reason=None,
	close_other_reason=None,
	close_remarks=None,
	no_stock_reduce=None,
	keep_remaining_by_row=None,
	keep_secondary_by_row=None,
):
	"""Check the SD Close Reason, then close through yrp."""
	selected_reason, other_reason = _validate_close_reason(
		sd_close_reason or close_reason, close_other_reason
	)
	return work_order_close.close_work_order(
		work_order,
		close_reason=selected_reason,
		close_other_reason=other_reason,
		close_remarks=close_remarks,
		keep_remaining_by_row=keep_remaining_by_row,
		close_options={
			"no_stock_reduce": no_stock_reduce,
			"keep_secondary_by_row": keep_secondary_by_row,
		},
	)


def _validate_close_reason(selected_reason, close_other_reason):
	selected_reason = (selected_reason or "").strip()
	if selected_reason not in SD_CLOSE_REASONS:
		frappe.throw(_("Select a valid SD Close Reason."))
	other_reason = (close_other_reason or "").strip()
	if selected_reason == "Others" and not other_reason:
		frappe.throw(_("Enter the other close reason."))
	if selected_reason != "Others":
		other_reason = ""
	return selected_reason, other_reason
