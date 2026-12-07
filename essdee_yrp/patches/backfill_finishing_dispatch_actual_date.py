import frappe


def execute():
	"""Fill blank dispatch Actual Dates with the posting date; dates already entered stay."""
	frappe.db.sql(
		"""update `tabSD YRP Finishing Plan Dispatch Log`
		set actual_date = posting_date
		where actual_date is null and posting_date is not null"""
	)
	frappe.db.sql(
		"""update `tabSD YRP Finishing Plan Dispatch` dispatch
		left join `tabYRP Stock Entry` stock_entry on stock_entry.name = dispatch.stock_entry
		set dispatch.actual_date = coalesce(stock_entry.posting_date, date(dispatch.creation))
		where dispatch.actual_date is null"""
	)
