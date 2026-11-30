import frappe
from frappe.utils import now_datetime

from essdee_yrp.telegram_approval.adapters import parse_roles
from essdee_yrp.telegram_approval.service import (
	REQUEST_DOCTYPE,
	SETTINGS_DOCTYPE,
	create_and_send_approval,
	finish_request_message,
)

DEFAULT_APPROVAL_ITEM_GROUP = "Purchase - Yarn"
MRP_SETTINGS_DOCTYPE = "SD YRP MRP Settings"
APPROVAL_ITEM_GROUP_DOCTYPE = "SD YRP MRP Settings Approval Item Group"
PENDING_APPROVAL_STATUS = "Pending Approval"
SYSTEM_MANAGER_ROLE = "System Manager"
REJECTION_FLAG = "purchase_order_approval_rejection"
ACTION_FLAG = "purchase_order_approval_action"
SEND_BLOCKED_REASON = "Link a Production Order or tick Development to send this Purchase Order for approval"
PURCHASE_ORDER_MESSAGE_TEMPLATE = """\
PURCHASE ORDER APPROVAL
───────────────────────
PO: {{ doc.name }}
Supplier: {{ doc.supplier_name or doc.supplier or "-" }}
PO Date: {% if doc.po_date or doc.transaction_date %}{{ format_date(doc.po_date or doc.transaction_date) }}{% else %}-{% endif %}

{% if doc.production_orders %}
PRODUCTION ORDERS ({{ doc.production_orders | length }})
───────────────────────
{% for row in doc.production_orders -%}
{{ loop.index }}. {{ row.production_order }} · {{ row.item_name }}
{% endfor %}
{% endif %}

ITEMS ({{ purchase_order_items | length }})
───────────────────────
{% for row in purchase_order_items %}
{{ loop.index }}. {{ row.item }}
   Quantity: {{ format_qty(row.qty) }}
   Lot: {{ row.lot or "-" }}
   Rate: {{ format_currency(row.rate) }}
{% endfor %}

Grand Total: {{ format_currency(doc.grand_total) }}"""
PURCHASE_ORDER_ROUTE_VALUES = {
	"enabled": 1,
	"reference_doctype": "Purchase Order",
	"process_type": "Field State",
	"trigger_field": "status",
	"trigger_value": PENDING_APPROVAL_STATUS,
	"approve_action": "Approve PO",
	"reject_action": "Reject PO",
	"target_field": "status",
	"approve_value": "Ordered",
	"reject_value": "Draft",
}
PURCHASE_ORDER_ROUTE_DEFAULTS = {
	"message_template": PURCHASE_ORDER_MESSAGE_TEMPLATE,
	"approve_roles": SYSTEM_MANAGER_ROLE,
	"reject_roles": SYSTEM_MANAGER_ROLE,
}


def get_approval_item_groups() -> set[str]:
	"""Configured approval Item Groups, exact match only; none configured means Purchase - Yarn."""
	return set(
		frappe.get_all(
			APPROVAL_ITEM_GROUP_DOCTYPE,
			filters={"parenttype": MRP_SETTINGS_DOCTYPE, "parentfield": "approval_item_groups"},
			pluck="item_group",
		)
		or [DEFAULT_APPROVAL_ITEM_GROUP]
	)


def get_approval_item_codes(item_codes) -> set[str]:
	"""Items whose own Item Group, or whose template's Item Group, needs approval."""
	item_codes = sorted({code for code in item_codes if code})
	if not item_codes:
		return set()
	groups = get_approval_item_groups()
	items = frappe.get_all(
		"Item",
		filters={"name": ["in", item_codes]},
		fields=["name", "item_group", "variant_of"],
		limit_page_length=0,
	)
	templates = sorted({item.variant_of for item in items if item.variant_of})
	approval_templates = set(
		frappe.get_all("Item", filters={"name": ["in", templates], "item_group": ["in", sorted(groups)]}, pluck="name")
		if templates
		else []
	)
	return {item.name for item in items if item.item_group in groups or item.variant_of in approval_templates}


def is_approval_item(item_code) -> bool:
	return item_code in get_approval_item_codes([item_code])


def get_approval_items(doc) -> set[str]:
	return get_approval_item_codes(row.get("item_code") for row in doc.get("items") or [])


def requires_item_approval(doc):
	return bool(doc.get("is_yrp_managed") and get_approval_items(doc))


def apply_draft_approval_status(doc, method=None):
	if (
		not doc.get("is_yrp_managed")
		or doc.docstatus != 0
		or doc.flags.get(REJECTION_FLAG)
	):
		return
	_validate_not_locked_for_edit(doc)
	if requires_item_approval(doc):
		doc.status = PENDING_APPROVAL_STATUS
	elif doc.status == PENDING_APPROVAL_STATUS:
		doc.status = "Draft"


def get_send_blocked_reason(doc) -> str:
	"""Why the approval request cannot be sent: needs a linked Production Order or Development ticked."""
	if doc.get("production_orders") or doc.get("is_development"):
		return ""
	return SEND_BLOCKED_REASON


def get_purchase_order_route(settings):
	return next(
		(
			route
			for route in (settings.routes or [])
			if route.get("enabled")
			and route.get("reference_doctype") == "Purchase Order"
			and route.get("group_chat_id")
		),
		None,
	)


def get_allowed_roles(fieldname) -> set[str]:
	"""Roles in the live Purchase Order route's approve_roles or reject_roles; empty means System Manager."""
	try:
		route = get_purchase_order_route(frappe.get_cached_doc(SETTINGS_DOCTYPE))
	except frappe.DoesNotExistError:
		route = None
	return parse_roles(route.get(fieldname) if route else None) or {SYSTEM_MANAGER_ROLE}


def _require_route_role(fieldname, action):
	allowed_roles = get_allowed_roles(fieldname)
	if not allowed_roles.intersection(frappe.get_roles()):
		frappe.throw(
			f"Only these roles can {action} this Purchase Order: {', '.join(sorted(allowed_roles))}",
			frappe.PermissionError,
		)


def validate_approval_submit(doc, method=None):
	if not doc.get("is_yrp_managed"):
		return
	if requires_item_approval(doc):
		_require_route_role("approve_roles", "approve or submit")


def _get_locked_purchase_order(name):
	frappe.db.get_value("Purchase Order", name, "name", for_update=True)
	return frappe.get_doc("Purchase Order", name)


def _validate_pending_approval_purchase_order(doc):
	if (
		not doc.get("is_yrp_managed")
		or doc.docstatus != 0
		or doc.status != PENDING_APPROVAL_STATUS
	):
		frappe.throw("Managed Purchase Order must be in Pending Approval before this action")
	if not requires_item_approval(doc):
		frappe.throw("Purchase Order must contain an item from the approval Item Groups in SD YRP MRP Settings")


def _in_telegram_action():
	return bool(getattr(frappe.local, "flags", {}).get("in_telegram_approval_action"))


def _current_user():
	return frappe.session.user


def get_live_request(name):
	rows = frappe.get_all(
		REQUEST_DOCTYPE,
		filters={
			"reference_doctype": "Purchase Order",
			"reference_name": name,
			"status": ["in", ["Queued", "Pending"]],
		},
		fields=["name", "status", "error"],
		order_by="creation desc",
		limit_page_length=1,
	)
	return rows[0] if rows else None


def _validate_not_locked_for_edit(doc):
	if not doc.get("name") or str(doc.get("name")).startswith("new-"):
		return
	live_request = get_live_request(doc.name)
	if live_request and live_request.get("status") in {"Queued", "Pending"}:
		frappe.throw(f"Purchase Order is locked by Telegram approval request {live_request.name}")


def _require_send_permissions(doc):
	if not frappe.has_permission("Purchase Order", ptype="create"):
		frappe.throw(
			"Purchase Order create permission is required to send an approval request",
			frappe.PermissionError,
		)
	doc.check_permission("read")


def _prepare_purchase_order_request(name):
	doc = _get_locked_purchase_order(name)
	_require_send_permissions(doc)
	_validate_pending_approval_purchase_order(doc)
	blocked_reason = get_send_blocked_reason(doc)
	if blocked_reason:
		frappe.throw(blocked_reason)
	return doc


def finalize_live_request(name, result_status, action_label):
	live_request = get_live_request(name)
	if not live_request:
		return None
	request_doc = frappe.get_doc(REQUEST_DOCTYPE, live_request.name)
	frappe_user = _current_user()
	request_doc.db_set(
		{
			"status": result_status,
			"action_taken": action_label,
			"frappe_user": frappe_user,
			"acted_on": now_datetime(),
			"error": None,
		}
	)
	finish_request_message(request_doc, action_label, frappe_user)
	return request_doc.name


def finalize_purchase_order_submission(doc, method=None):
	if _in_telegram_action():
		return
	action_label = (
		"Approve PO"
		if (doc.get("flags") or {}).get(ACTION_FLAG) == "approve"
		else "Submit PO"
	)
	finalize_live_request(doc.name, "Approved", action_label)


@frappe.whitelist()
def approve_purchase_order(name):
	_require_route_role("approve_roles", "approve or submit")
	doc = _get_locked_purchase_order(name)
	_validate_pending_approval_purchase_order(doc)
	doc.flags[ACTION_FLAG] = "approve"
	doc.submit()
	if not _in_telegram_action():
		finalize_live_request(name, "Approved", "Approve PO")
	return {"name": doc.name, "status": doc.status, "docstatus": doc.docstatus}


@frappe.whitelist()
def reject_purchase_order(name, reason=None):
	_require_route_role("reject_roles", "reject")
	doc = _get_locked_purchase_order(name)
	_validate_pending_approval_purchase_order(doc)
	reason = str(reason or "").strip()
	doc.flags[REJECTION_FLAG] = True
	doc.status = "Draft"
	doc.save(ignore_permissions=True)
	if reason:
		doc.add_comment("Comment", f"Purchase Order approval rejected: {reason}")
	if not _in_telegram_action():
		finalize_live_request(name, "Rejected", "Reject PO")
	return {"name": doc.name, "status": doc.status, "docstatus": doc.docstatus}


def ensure_purchase_order_approval_route():
	"""Force fixed values on the enabled Purchase Order route with its own group chat; fill empty template and roles."""
	try:
		settings = frappe.get_cached_doc(SETTINGS_DOCTYPE)
	except frappe.DoesNotExistError:
		return None
	po_route = get_purchase_order_route(settings)
	if not po_route:
		return None
	values = dict(PURCHASE_ORDER_ROUTE_VALUES)
	values.update(
		{fieldname: value for fieldname, value in PURCHASE_ORDER_ROUTE_DEFAULTS.items() if not po_route.get(fieldname)}
	)
	changed = False
	for fieldname, value in values.items():
		if po_route.get(fieldname) != value:
			if isinstance(po_route, dict):
				po_route[fieldname] = value
			else:
				po_route.set(fieldname, value)
			changed = True
	if changed:
		settings.save(ignore_permissions=True)
	return po_route.name


@frappe.whitelist()
def send_purchase_order_request(name):
	_prepare_purchase_order_request(name)
	live_request = get_live_request(name)
	if live_request:
		return {
			"request": live_request.name,
			"status": live_request.status,
			"error": live_request.get("error"),
		}
	route_name = ensure_purchase_order_approval_route()
	if not route_name:
		frappe.throw("Configure an enabled Purchase Order Telegram approval route first")
	settings = frappe.get_cached_doc(SETTINGS_DOCTYPE)
	if not settings.enabled:
		frappe.throw("Telegram approvals are not enabled")
	route = next(
		(
			route
			for route in settings.routes
			if route.name == route_name and route.enabled and route.reference_doctype == "Purchase Order"
		),
		None,
	)
	if not route:
		frappe.throw("Purchase Order Telegram approval route is not available")
	request_name = create_and_send_approval("Purchase Order", name, route.name)
	request_doc = frappe.get_doc(REQUEST_DOCTYPE, request_name)
	return {
		"request": request_doc.name,
		"status": request_doc.status,
		"error": request_doc.get("error"),
	}


@frappe.whitelist()
def get_purchase_order_approval_state(name):
	doc = frappe.get_doc("Purchase Order", name)
	doc.check_permission("read")
	live_request = get_live_request(name)
	send_blocked_reason = get_send_blocked_reason(doc)
	return {
		"pending_approval": bool(
			doc.get("is_yrp_managed")
			and doc.docstatus == 0
			and doc.status == PENDING_APPROVAL_STATUS
		),
		"live_request": dict(live_request) if live_request else None,
		"can_send_request": not live_request and not send_blocked_reason,
		"send_blocked_reason": send_blocked_reason,
	}
