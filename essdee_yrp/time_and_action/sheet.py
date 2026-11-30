"""/web Planning T&A sheet: every T&A as one row with planned and actual dates per action, like the delivery plan sheet."""

import frappe
from frappe import _

from essdee_yrp.time_and_action.create import LOT, TIME_AND_ACTION

DETAIL = "SD YRP Time and Action Detail"
ACTION_MASTER = "SD YRP Action Master"
ROW_FIELDS = (
	"name",
	"lot",
	"item",
	"sizes",
	"qty",
	"status",
	"delay",
	"rescheduled_delay",
	"start_date",
	"end_date",
	"master",
	"master_description",
	"fabric",
	"product_type",
	"emblishment",
	"season",
	"production_order",
	"assigned_person_name",
	"cutting_qty",
)
STEP_FIELDS = ("lead_time", "planned", "rescheduled", "actual", "diff", "reason")


@frappe.whitelist()
def get_time_and_action_sheet(
	masters: list | str | None = None,
	status: str | None = None,
	search: str | None = None,
	season: str | None = None,
) -> dict:
	"""T&A rows with one cell per action, and the actions in sheet order; read in one query. `masters`: Action Masters, a list or JSON list."""
	if not frappe.has_permission(TIME_AND_ACTION, "read"):
		frappe.throw(_("Not permitted to read Time and Action"), frappe.PermissionError)
	masters = frappe.parse_json(masters) if isinstance(masters, str) else masters
	records = get_sheet_query(masters, status, search, season).run(as_dict=True)
	return group_sheet_rows(records)


def get_sheet_query(masters=None, status=None, search=None, season=None):
	"""T&A x action rows with Lot and Action Master facts, honouring the user's T&A read permissions."""
	parent = frappe.qb.DocType(TIME_AND_ACTION)
	detail = frappe.qb.DocType(DETAIL)
	lot = frappe.qb.DocType(LOT)
	action_master = frappe.qb.DocType(ACTION_MASTER)
	filters = {"status": status} if status else {}
	if masters:
		filters["master"] = ["in", masters]
	query = (
		frappe.qb.get_query(TIME_AND_ACTION, fields=["name"], filters=filters, ignore_permissions=False)
		.inner_join(detail)
		.on(
			(detail.parent == parent.name)
			& (detail.parenttype == TIME_AND_ACTION)
			& (detail.parentfield == "details")
		)
		.left_join(lot)
		.on((parent.against == LOT) & (lot.name == parent.against_id))
		.left_join(action_master)
		.on(action_master.name == parent.master)
		.select(
			parent.against_id.as_("lot"),
			parent.item,
			parent.sizes,
			parent.qty,
			parent.status,
			parent.delay,
			parent.rescheduled_delay,
			parent.start_date,
			parent.end_date,
			parent.master,
			action_master.description.as_("master_description"),
			action_master.fabric,
			action_master.product_type,
			action_master.emblishment,
			lot.season,
			lot.production_order,
			lot.assigned_person_name,
			lot.total_cutting_qty.as_("cutting_qty"),
			detail.action,
			detail.lead_time,
			detail.date.as_("planned"),
			detail.rescheduled_date.as_("rescheduled"),
			detail.actual_date.as_("actual"),
			detail.date_diff.as_("diff"),
			detail.reason,
		)
		.orderby(parent.start_date)
		.orderby(parent.name)
		.orderby(detail.idx)
	)
	if search:
		pattern = f"%{search}%"
		query = query.where(
			parent.against_id.like(pattern) | parent.item.like(pattern) | parent.name.like(pattern)
		)
	if season:
		query = query.where(lot.season == season)
	return query


def group_sheet_rows(records: list[dict]) -> dict:
	"""One row per T&A with `steps` keyed by action, and the actions merged in each T&A's own order."""
	rows = {}
	sequences = {}
	for record in records:
		row = rows.setdefault(
			record.name, {**{field: record.get(field) for field in ROW_FIELDS}, "steps": {}}
		)
		row["steps"][record.action] = {field: record.get(field) for field in STEP_FIELDS}
		sequences.setdefault(record.name, []).append(record.action)
	steps = [{"action": action} for action in merge_step_order(sequences.values())]
	return {"steps": steps, "rows": list(rows.values())}


def merge_step_order(sequences) -> list[str]:
	"""Actions of every sequence once; an action new to the list lands right after the action it follows."""
	order = []
	for sequence in sequences:
		previous = None
		for action in sequence:
			if action not in order:
				order.insert(order.index(previous) + 1 if previous else len(order), action)
			previous = action
	return order
