import frappe
from frappe import _
from frappe.model.workflow import get_transitions, has_approval_access

APPROVAL_PENDING = "Approval Pending"
APPROVED = "Approved"


@frappe.whitelist()
def get_process_cost_actions(process_costs):
	"""{Process Cost: workflow actions the current user may apply from a bulk row}."""
	names = frappe.parse_json(process_costs) if isinstance(process_costs, str) else process_costs
	return {name: get_allowed_actions(name) for name in names or []}


def get_allowed_actions(name):
	"""Send for Approval and Approve, each only when the workflow lets this user apply it.

	A Draft can be approved in one click when the user may both send and approve it.
	"""
	return get_actions_for_process_cost(frappe.get_doc("YRP Process Cost", name))


def get_actions_for_process_cost(process_cost):
	"""Allowed actions for a loaded Process Cost; see get_allowed_actions."""
	if not frappe.has_permission("YRP Process Cost", "read", doc=process_cost):
		return []
	actions = []
	pending = process_cost if process_cost.workflow_state == APPROVAL_PENDING else None
	send = get_user_transition(process_cost, APPROVAL_PENDING)
	if send:
		actions.append({"actions": [send.action], "label": _("Send for Approval")})
		pending = frappe.get_doc(process_cost.as_dict())
		pending.workflow_state = APPROVAL_PENDING
	approve = get_user_transition(pending, APPROVED) if pending else None
	if approve:
		steps = [send.action, approve.action] if send else [approve.action]
		actions.append({"actions": steps, "label": _("Approve")})
	return actions


def get_user_transition(process_cost, next_state):
	user = frappe.session.user
	return next(
		(
			frappe._dict(transition)
			for transition in get_transitions(process_cost)
			if transition.get("next_state") == next_state
			and has_approval_access(user, process_cost, transition)
		),
		None,
	)
