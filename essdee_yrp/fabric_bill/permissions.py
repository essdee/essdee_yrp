import frappe


def has_permission(doc, ptype=None, user=None, debug=False):
	"""Only a System Manager edits a Closed bill; everyone else edits it only while Unclosed."""
	if ptype != "write" or doc.get("status") != "Closed":
		return True
	user = user or frappe.session.user
	return user == "Administrator" or "System Manager" in frappe.get_roles(user)
