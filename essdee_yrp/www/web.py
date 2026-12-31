"""Context provider for the SD YRP custom SPA at `/web`.

Serves the Vue 3 + PrimeVue single-page app built into
`essdee_yrp/public/frontend/`. Same serving pattern as the bench's other
custom-frontend apps:

  1. Guests are redirected to /login?redirect-to=/web.
  2. The hashed Vite entry assets (essdee-<hash>.js / index-<hash>.css) are
     resolved at request time by globbing the build output, so the template
     always points at the current bundle without a rebuild step touching this
     file.
  3. The client receives `frappe.boot` (user via load_user() — carries roles +
     can_read/can_create/... used by usePermissions) and a CSRF token.

The `/web/<path:app_path>` deep links are routed here via `website_route_rules`
in hooks.py so the Vue router (history mode, base "/web") owns sub-paths.
"""

import glob
import json
import os

import frappe
import frappe.sessions
from frappe.core.doctype.navbar_settings.navbar_settings import get_app_logo

no_cache = 1


# The exact DocTypes the /web SPA exposes. CHECKLIST RULE (spec §8.1): whenever
# a routed doctype is added to the frontend, add it HERE so
# _apply_accurate_web_perms keeps correcting boot's leaky perm superset. Keep
# hooks.py `yrp_web_doctype_catalog` (base yrp's ui_config validation input) in
# the same order. The SPA gates sidebar / command palette / home visibility on
# frappe.boot.user.can_read, but Frappe's load_user()/build_permissions() emits a
# can_read list that is a SUPERSET of real access — it stops at "a role grants a read
# rule" and never runs the full has_permission() check (user permissions, permlevel,
# if_owner). Result: doctypes the user genuinely cannot read (e.g. Stock Entry for a
# Merchandiser) still appear in can_read and leak into the UI. We recompute the
# permission lists for exactly these candidates using the authoritative
# frappe.has_permission() so every SPA gate hides what the user truly can't access.
# A catalogued DocType may belong to an optional app, so DocTypes missing on this
# site are skipped and dropped.
WEB_DOCTYPES = (
	"SD YRP Cutting Plan",
	"SD YRP Sewing Plan",
	"SD YRP Sewing Plan Entry Detail",
	"SD YRP Finishing Plan",
	"SD YRP Finishing Plan Dispatch",
	"SD YRP Lot",
	"YRP Work Order",
	"YRP Work Order Correction",
	"YRP Debit",
	"YRP Delivery Challan",
	"YRP Goods Received Note",
	"YRP Process Cost",
	"SD YRP Lot Transfer",
	"YRP Stock Entry",
	"Item",
	"YRP Item Price",
	"YRP Item Production Detail",
	"YRP Production Order",
	"YRP Terms and Condition",
	"SD YRP Product",
	"SD YRP Product Release",
	"SD YRP Lotwise Item Profit",
	"YRP Purchase Invoice",
	"YRP Bill Tracking",
	"Purchase Order",
	"SD YRP Cut Panel Movement",
	"SD YRP Cut Bundle Edit",
	"SD YRP Box Sticker Print",
	"YRP Excel Sticker Print",
	"SD YRP Cutting Order",
	"SD YRP Cutting Bulk Lay Sheets",
	"SD YRP Cutting Laysheet Planner",
	"SD YRP Essdee Quality Inspection",
	"SD YRP Operation Bulletin",
	"SD YRP Sewing Operation",
	"SD YRP Sewing Machine Type",
	"SD YRP Sewing Machine",
	"SD YRP Daily Sewing Allocation",
	"SD YRP NPT Issue",
	"SD YRP Sewing NPT Log",
	"SD YRP Hourly Operator Entry",
	"SD YRP Checker Performance Entry",
	"SD YRP Work Entry",
	"SD YRP Work Entry Item Rate",
	"SD YRP Work Entry Operation",
)

# Every DocType checked by /web's listPermission.js (plus WEB_DOCTYPES) so direct
# /web/sales/<portal> loads keep authoritative can_read for sidebar/search/navigation
# without building full 600-DocType Desk permission lists during the HTML request.
_SALES_PORTAL_READ_DOCTYPES = (
	*WEB_DOCTYPES,
	"SD YRP Bulk Work Order",
	"SD YRP Work Order Assignment",
	"SD YRP Fabric Bill",
	"Supplier",
	"YRP Item Attribute Value",
	"SD YRP Product Season",
	"SD YRP Cutting LaySheet",
)

# boot.user key -> has_permission ptype used by the SPA's usePermissions composable.
_PTYPE_KEYS = {
	"can_read": "read",
	"can_create": "create",
	"can_write": "write",
	"can_submit": "submit",
	"can_cancel": "cancel",
	"can_delete": "delete",
}

# Only the user fields actually consumed by /web; omits ~90 KB of Desk-only permission
# arrays (all_read, can_print, can_search, can_get_report, can_export, can_email, defaults, ...).
_WEB_USER_KEYS = (
	"name",
	"email",
	"first_name",
	"last_name",
	"full_name",
	"user_image",
	"user_type",
	"language",
	"desk_theme",
	"mute_sounds",
	"roles",
	"can_read",
	"can_create",
	"can_write",
	"can_submit",
	"can_cancel",
	"can_delete",
)

# Native /web pages under /web/sales that do not use the Sales portal bundle or partner boot.
_NATIVE_SALES_PREFIXES = (
	"/web/sales/production-orders",
	"/web/sales/item-prices",
	"/web/sales/reports",
)

_FRONTEND_BASE = "/assets/essdee_yrp/frontend/"
_SALES_WORKSPACE_MANIFEST_KEYS = {
	"orders": "src/departments/sales/portal/config/workspaces/orders.js",
	"packing-slips": "src/departments/sales/portal/config/workspaces/packing-slips.js",
	"packing_slips": "src/departments/sales/portal/config/workspaces/packing-slips.js",
	"stock": "src/departments/sales/portal/config/workspaces/stock.js",
	"distributor-stock": "src/departments/sales/portal/config/workspaces/distributor-stock.js",
	"return-goods": "src/departments/sales/portal/config/workspaces/return-goods.js",
	"return_goods": "src/departments/sales/portal/config/workspaces/return-goods.js",
	"agents": "src/departments/sales/portal/config/workspaces/agent.js",
	"agent": "src/departments/sales/portal/config/workspaces/agent.js",
	"sales-representative": "src/departments/sales/portal/config/workspaces/sales-rep.js",
	"accounts": "src/departments/sales/portal/config/workspaces/accounts.js",
	"supplier": "src/departments/sales/portal/config/workspaces/supplier.js",
	"masters": "src/departments/sales/portal/config/workspaces/masters.js",
	"master": "src/departments/sales/portal/config/workspaces/masters.js",
	"scheme": "src/departments/sales/portal/config/workspaces/scheme.js",
	"merchandiser": "src/departments/sales/portal/config/workspaces/merchandiser.js",
	"audit": "src/departments/sales/portal/config/workspaces/audit.js",
	"fabric-bills": "src/departments/sales/portal/config/workspaces/fabric-bills.js",
}
_SALES_PAGE_MANIFEST_KEYS = {
	"order-process": "src/departments/sales/portal/pages/order-process/OrderProcessView.vue",
	"whatsapp-dashboard": "src/departments/sales/portal/pages/relay/RelayDashboardPage.vue",
}
_MANIFEST_CACHE = {"path": None, "mtime": None, "data": None}


def get_context(context):
	if frappe.session.user == "Guest":
		frappe.local.flags.redirect_location = "/login?redirect-to=/web"
		raise frappe.Redirect

	partner_boot = _safe_partner_boot()
	if partner_boot and partner_boot.get("csrf_token"):
		csrf_token = partner_boot["csrf_token"]
	else:
		csrf_token = frappe.sessions.get_csrf_token()
		frappe.db.commit()

	context.csrf_token = csrf_token
	context.boot = get_boot()
	context.partner_boot = partner_boot
	context.no_cache = 1
	context.no_header = 1
	context.no_sidebar = 1
	context.no_breadcrumbs = 1

	js_file, css_file = _resolve_frontend_assets()
	context.frontend_js = js_file
	context.frontend_css = css_file

	preload_js, preload_css = _resolve_sales_preloads(entry_js=js_file, entry_css=css_file)
	context.sales_preload_js = preload_js
	context.sales_preload_css = preload_css
	context.sales_prefetch_js = _resolve_sales_early_prefetch()

	return context


def _frontend_dir():
	return os.path.realpath(os.path.join(os.path.dirname(__file__), "..", "public", "frontend"))


def _load_vite_manifest(manifest_path=None):
	"""Read `.vite/manifest.json` with mtime caching; return None cleanly if missing or unreadable."""
	path = manifest_path or os.path.join(_frontend_dir(), ".vite", "manifest.json")
	try:
		mtime = os.path.getmtime(path)
	except OSError:
		return None
	if _MANIFEST_CACHE["path"] == path and _MANIFEST_CACHE["mtime"] == mtime:
		return _MANIFEST_CACHE["data"]
	try:
		with open(path, encoding="utf-8") as handle:
			data = json.load(handle)
		if not isinstance(data, dict):
			return None
	except (OSError, ValueError):
		return None
	_MANIFEST_CACHE["path"] = path
	_MANIFEST_CACHE["mtime"] = mtime
	_MANIFEST_CACHE["data"] = data
	return data


def _resolve_frontend_assets():
	"""Return (js_url, css_url) for the current hashed Vite entry files."""
	manifest = _load_vite_manifest()
	if manifest and isinstance(manifest.get("index.html"), dict):
		entry = manifest["index.html"]
		entry_file = entry.get("file")
		if entry_file:
			css_list = entry.get("css") or []
			return _FRONTEND_BASE + entry_file, (_FRONTEND_BASE + css_list[0]) if css_list else ""

	assets_dir = os.path.join(_frontend_dir(), "assets")
	base = _FRONTEND_BASE + "assets/"
	js_file = base + "essdee.js"
	css_file = ""

	# Entry JS uses the distinct "essdee-" prefix (set in vite.config.js
	# entryFileNames) so this never accidentally matches a vendor chunk.
	js_matches = glob.glob(os.path.join(assets_dir, "essdee-*.js"))
	if js_matches:
		js_file = base + os.path.basename(js_matches[0])

	# Entry CSS is emitted as index-<hash>.css (Vite names extracted entry CSS
	# via assetFileNames [name]=index). Route-level CSS is named after its
	# component (DynamicListPage-*.css, …), so index-*.css uniquely matches the
	# global entry stylesheet.
	css_matches = glob.glob(os.path.join(assets_dir, "index-*.css"))
	if css_matches:
		css_file = base + os.path.basename(css_matches[0])

	return js_file, css_file


def _resolve_sales_early_prefetch(request_path=None, *, manifest=None):
	"""Return the standalone early-prefetch module URL on direct /web/sales/<portal> loads, else ''."""
	normalized = _normalize_request_path(request_path)
	if not _is_sales_portal_route(normalized):
		return ""
	if "essdee_yrp_partner" not in frappe.get_installed_apps():
		return ""
	data = manifest if manifest is not None else _load_vite_manifest()
	if not data:
		return ""
	entry = data.get("src/departments/sales/salesEarlyPrefetch.js")
	if isinstance(entry, dict) and entry.get("file"):
		return _FRONTEND_BASE + entry["file"]
	return ""


def _resolve_sales_preloads(request_path=None, *, entry_js="", entry_css="", manifest=None):
	"""Return (modulepreload_js_urls, stylesheet_css_urls) for direct /web/sales/<portal> loads.

	Returns ([], []) for non-portal /web routes and whenever the Vite manifest is missing.
	"""
	normalized = _normalize_request_path(request_path)
	if not _is_sales_portal_route(normalized):
		return [], []
	if "essdee_yrp_partner" not in frappe.get_installed_apps():
		return [], []

	data = manifest if manifest is not None else _load_vite_manifest()
	if not data:
		return [], []

	rest = normalized[len("/web/sales/") :].split("/")
	segment = (rest[0] or "").lower()
	sub = (rest[1] or "").lower() if len(rest) > 1 else ""
	tail = (rest[-1] or "").lower() if len(rest) > 1 else ""

	roots = [
		"index.html",
		"src/departments/sales/portalGuard.js",
		"src/departments/sales/SalesPortalShell.vue",
	]
	is_standalone_editor = (
		(segment == "orders" and (sub == "new" or tail == "edit"))
		or (segment in ("packing-slips", "packing_slips") and tail in ("edit", "cartons"))
	)
	if not is_standalone_editor and segment in _SALES_WORKSPACE_MANIFEST_KEYS:
		roots.append("src/departments/sales/portal/pages/WorkspacePage.vue")
		roots.append(_SALES_WORKSPACE_MANIFEST_KEYS[segment])
	elif segment in _SALES_PAGE_MANIFEST_KEYS:
		roots.append(_SALES_PAGE_MANIFEST_KEYS[segment])

	visited = set()
	js_urls = []
	css_urls = []
	seen_js = {entry_js} if entry_js else set()
	seen_css = {entry_css} if entry_css else set()

	def walk(key):
		if key in visited:
			return
		visited.add(key)
		chunk = data.get(key)
		if not isinstance(chunk, dict):
			return
		file_path = chunk.get("file")
		if file_path and file_path.endswith(".js"):
			url = _FRONTEND_BASE + file_path
			if url not in seen_js:
				seen_js.add(url)
				js_urls.append(url)
		for css_path in chunk.get("css") or ():
			url = _FRONTEND_BASE + css_path
			if url not in seen_css:
				seen_css.add(url)
				css_urls.append(url)
		for imp in chunk.get("imports") or ():
			walk(imp)

	for root in roots:
		walk(root)

	return js_urls, css_urls


def _apply_accurate_web_perms(user):
	"""Overwrite the SPA's candidate DocTypes in each boot permission list with the
	authoritative has_permission() verdict for the current session user, so the UI
	never shows a DocType the user cannot actually access. Administrator/System
	Manager naturally pass has_permission for all, so they keep full visibility."""
	existing = set(frappe.get_all("DocType", filters={"name": ["in", WEB_DOCTYPES]}, pluck="name"))
	for key, ptype in _PTYPE_KEYS.items():
		allowed = set(user.get(key) or [])
		for dt in WEB_DOCTYPES:
			if dt in existing and frappe.has_permission(dt, ptype):
				allowed.add(dt)
			else:
				allowed.discard(dt)
		user[key] = sorted(allowed)
	return user


_USER_PROFILE_FIELDS = (
	"email",
	"first_name",
	"last_name",
	"full_name",
	"user_image",
	"user_type",
	"language",
	"desk_theme",
	"mute_sounds",
)


def _get_user_profile(user_obj):
	doc = getattr(user_obj, "doc", None)
	if doc is not None:
		return {key: doc.get(key) for key in _USER_PROFILE_FIELDS}
	return frappe.db.get_value("User", user_obj.name, list(_USER_PROFILE_FIELDS), as_dict=True) or {}


def _build_full_web_user_permissions(user_obj):
	if not user_obj.can_read:
		user_obj.build_permissions()
	perms = {key: list(getattr(user_obj, key, None) or []) for key in _PTYPE_KEYS}
	return _apply_accurate_web_perms(perms)


def _build_sales_portal_read_permissions(user_obj):
	"""Authoritative `can_read` for /web list/sidebar/search routes without scanning all Desk DocTypes."""
	existing = set(
		frappe.get_all("DocType", filters={"name": ["in", _SALES_PORTAL_READ_DOCTYPES]}, pluck="name")
	)
	if user_obj.name == "Administrator":
		can_read = sorted(existing)
	else:
		can_read = sorted(dt for dt in existing if frappe.has_permission(dt, "read"))
	perms = {key: [] for key in _PTYPE_KEYS}
	perms["can_read"] = can_read
	perms["_partial_perms"] = True
	return perms


@frappe.whitelist()
def get_web_user_permissions():
	"""Full authoritative /web boot permission arrays for on-demand hydration when leaving /web/sales."""
	return _build_full_web_user_permissions(frappe.get_user())


def get_boot(request_path=None):
	user_obj = frappe.get_user()
	user_fields = _get_user_profile(user_obj)
	user = {key: user_fields.get(key) for key in _WEB_USER_KEYS if key in user_fields}
	user["name"] = user_obj.name
	user["roles"] = list(user_obj.get_roles())
	if _is_sales_portal_route(request_path):
		user.update(_build_sales_portal_read_permissions(user_obj))
	else:
		user.update(_build_full_web_user_permissions(user_obj))
	return {
		"site_name": frappe.local.site,
		# The SPA uses the separate socket port only under the development server.
		"socketio_port": frappe.conf.socketio_port or 9000,
		"dev_server": bool(frappe._dev_server),
		# Desk's logo: Website Settings / Navbar Settings app_logo, else the app_logo_url hook.
		"app_logo": get_app_logo(),
		# Desk's sound list (frappe hooks `sounds`): name, src, volume.
		"sounds": frappe.get_hooks("sounds"),
		"user": user,
		"partner_installed": "essdee_yrp_partner" in frappe.get_installed_apps(),
		# Per-user UI config is resolved by Essdee and injected synchronously.
		# On failure, the SPA uses its compiled-in workspace defaults.
		"ui_config": _safe_ui_config(),
		"essdee_yrp_supplier_preferences": _safe_supplier_preferences(),
		"essdee_yrp_user_suppliers": _safe_user_suppliers(),
	}


def _safe_supplier_preferences():
	try:
		from essdee_yrp.supplier_preference import safe_user_preferences

		return safe_user_preferences()
	except Exception:
		return {}


def _safe_user_suppliers():
	try:
		from essdee_yrp.supplier_preference import safe_user_mapped_suppliers

		return safe_user_mapped_suppliers()
	except Exception:
		return []


def _normalize_request_path(request_path=None):
	if request_path is None:
		req = getattr(frappe.local, "request", None)
		request_path = getattr(req, "path", "") or ""
		if not request_path:
			app_path = (getattr(frappe.local, "form_dict", None) or {}).get("app_path") or ""
			if app_path:
				request_path = f"/web/{app_path.lstrip('/')}"
	return (request_path or "").split("?", 1)[0].rstrip("/")


def _is_native_sales_path(normalized):
	return any(normalized == prefix or normalized.startswith(f"{prefix}/") for prefix in _NATIVE_SALES_PREFIXES)


def _is_sales_portal_route(request_path=None):
	"""True only for direct /web/sales/<portal-route> HTML loads (not landing or native /web/sales pages)."""
	normalized = _normalize_request_path(request_path)
	return normalized.startswith("/web/sales/") and not _is_native_sales_path(normalized)


def _is_sales_request(request_path=None):
	"""True only for direct /web/sales landing and /web/sales/<portal-route> HTML loads."""
	normalized = _normalize_request_path(request_path)
	if normalized == "/web/sales":
		return True
	return _is_sales_portal_route(normalized)


def _safe_partner_boot(request_path=None):
	"""Embed essdee_yrp_partner's exact get_boot() payload on direct /web/sales loads.

	Only runs when essdee_yrp_partner is installed on this site, returns None for
	non-Sales /web pages, and never breaks /web if anything fails.
	"""
	if not _is_sales_request(request_path):
		return None
	if "essdee_yrp_partner" not in frappe.get_installed_apps():
		return None
	try:
		from essdee_yrp_partner.api.boot import get_boot as get_partner_boot

		return get_partner_boot()
	except Exception:
		try:
			frappe.log_error(title="/web: partner boot failure")
		except Exception:
			pass
		return None


def _safe_ui_config():
	"""Boot must survive ui_config raising ANYTHING (spec §8.1, §14 row 16).

	``get_config_for_boot`` already catches its own exceptions and returns
	``{"config": ..., "meta": ...}`` or ``None`` — this wrapper additionally
	survives the import itself failing (e.g. a base-yrp deploy mid-flight), so
	the /web page can never 500 because of UI config."""
	try:
		from essdee_yrp.ui_config import get_config_for_boot

		return get_config_for_boot()
	except Exception:
		# The log write itself must also be guarded — if Error Log insertion
		# raises (DB trouble, log table locked), boot still must not 500.
		try:
			frappe.log_error(title="/web: ui_config boot failure")
		except Exception:
			pass
		return None
