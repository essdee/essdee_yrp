"""Tests for optional server-side partner boot injection on direct /web/sales loads."""

from unittest.mock import patch

import frappe
from frappe.tests.utils import FrappeTestCase

from essdee_yrp.www import web


class TestWebPartnerBoot(FrappeTestCase):
	def test_non_sales_routes_never_embed_partner_boot(self):
		for path in (
			"/web",
			"/web/",
			"/web/cutting/plans",
			"/web/sales-other",
			"/web/sales/production-orders",
			"/web/sales/production-orders/PO-0001",
			"/web/sales/item-prices",
			"/web/sales/reports",
		):
			self.assertIsNone(web._safe_partner_boot(request_path=path), f"expected None for {path}")

	def test_sales_routes_skip_when_partner_app_not_installed(self):
		with patch.object(frappe, "get_installed_apps", return_value=["frappe", "erpnext", "essdee_yrp"]):
			self.assertIsNone(web._safe_partner_boot(request_path="/web/sales/orders"))

	def test_sales_routes_embed_identical_partner_get_boot_when_installed(self):
		if "essdee_yrp_partner" not in frappe.get_installed_apps():
			self.skipTest("essdee_yrp_partner not installed on test site")

		from essdee_yrp_partner.api.boot import get_boot as partner_get_boot

		expected = partner_get_boot()
		for path in ("/web/sales", "/web/sales/orders"):
			actual = web._safe_partner_boot(request_path=path)
			self.assertIsInstance(actual, dict)
			self.assertEqual(actual, expected)

	def test_partner_boot_failure_never_breaks_web(self):
		with (
			patch.object(frappe, "get_installed_apps", return_value=["frappe", "essdee_yrp", "essdee_yrp_partner"]),
			patch("essdee_yrp_partner.api.boot.get_boot", side_effect=RuntimeError("boom")),
			patch.object(frappe, "log_error"),
		):
			self.assertIsNone(web._safe_partner_boot(request_path="/web/sales/orders"))

	def test_sales_preloads_cope_with_missing_manifest(self):
		with patch.object(web, "_load_vite_manifest", return_value=None):
			js_urls, css_urls = web._resolve_sales_preloads(request_path="/web/sales/orders")
		self.assertEqual(js_urls, [])
		self.assertEqual(css_urls, [])

	def test_sales_preloads_only_emit_for_sales_portal_routes(self):
		sample_manifest = {
			"index.html": {
				"file": "assets/essdee-111.js",
				"css": ["assets/index-111.css"],
				"imports": ["_shared.js"],
			},
			"_shared.js": {"file": "assets/shared-222.js"},
			"src/departments/sales/portalGuard.js": {
				"file": "assets/portalGuard-333.js",
				"imports": ["_boot.js"],
			},
			"_boot.js": {"file": "assets/sales-portal-boot-444.js"},
			"src/departments/sales/SalesPortalShell.vue": {
				"file": "assets/SalesPortalShell-555.js",
				"css": ["assets/SalesPortalShell-555.css"],
			},
			"src/departments/sales/portal/pages/WorkspacePage.vue": {
				"file": "assets/WorkspacePage-666.js",
			},
			"src/departments/sales/portal/config/workspaces/orders.js": {
				"file": "assets/orders-777.js",
			},
			"src/departments/sales/portal/config/workspaces/packing-slips.js": {
				"file": "assets/packing-slips-888.js",
			},
		}
		with patch.object(frappe, "get_installed_apps", return_value=["frappe", "essdee_yrp", "essdee_yrp_partner"]):
			for path in ("/web", "/web/cutting/plans", "/web/sales", "/web/sales/production-orders", "/web/sales/reports"):
				js_urls, css_urls = web._resolve_sales_preloads(
					request_path=path,
					entry_js="/assets/essdee_yrp/frontend/assets/essdee-111.js",
					entry_css="/assets/essdee_yrp/frontend/assets/index-111.css",
					manifest=sample_manifest,
				)
				self.assertEqual((js_urls, css_urls), ([], []), f"expected no preloads for {path}")

			orders_js, orders_css = web._resolve_sales_preloads(
				request_path="/web/sales/orders?tab=all",
				entry_js="/assets/essdee_yrp/frontend/assets/essdee-111.js",
				entry_css="/assets/essdee_yrp/frontend/assets/index-111.css",
				manifest=sample_manifest,
			)
			self.assertNotIn("/assets/essdee_yrp/frontend/assets/essdee-111.js", orders_js)
			self.assertIn("/assets/essdee_yrp/frontend/assets/shared-222.js", orders_js)
			self.assertIn("/assets/essdee_yrp/frontend/assets/portalGuard-333.js", orders_js)
			self.assertIn("/assets/essdee_yrp/frontend/assets/WorkspacePage-666.js", orders_js)
			self.assertIn("/assets/essdee_yrp/frontend/assets/orders-777.js", orders_js)
			self.assertNotIn("/assets/essdee_yrp/frontend/assets/packing-slips-888.js", orders_js)
			self.assertEqual(orders_css, ["/assets/essdee_yrp/frontend/assets/SalesPortalShell-555.css"])

	def test_boot_user_omits_unused_desk_keys_while_keeping_web_fields(self):
		user = web.get_boot()["user"]
		for kept in ("name", "full_name", "roles", "can_read", "can_create", "can_write", "can_submit", "can_cancel", "can_delete"):
			self.assertIn(kept, user)
		for dropped in ("all_read", "can_print", "can_search", "can_get_report", "can_export", "can_email", "defaults"):
			self.assertNotIn(dropped, user)

	def test_sales_early_prefetch_only_emits_for_sales_portal_routes_with_manifest(self):
		sample_manifest = {
			"src/departments/sales/salesEarlyPrefetch.js": {"file": "assets/salesEarlyPrefetch-abc.js"},
		}
		with patch.object(frappe, "get_installed_apps", return_value=["frappe", "essdee_yrp", "essdee_yrp_partner"]):
			self.assertEqual(
				web._resolve_sales_early_prefetch(request_path="/web/sales/orders?tab=all", manifest=sample_manifest),
				"/assets/essdee_yrp/frontend/assets/salesEarlyPrefetch-abc.js",
			)
			for path in ("/web", "/web/cutting/plans", "/web/sales", "/web/sales/production-orders"):
				self.assertEqual(
					web._resolve_sales_early_prefetch(request_path=path, manifest=sample_manifest),
					"",
					f"expected no early prefetch for {path}",
				)
		with patch.object(web, "_load_vite_manifest", return_value=None):
			self.assertEqual(web._resolve_sales_early_prefetch(request_path="/web/sales/orders"), "")

	def test_sales_portal_boot_uses_partial_read_perms_and_hydrates_full_perms_on_demand(self):
		full_boot = web.get_boot(request_path="/web")
		self.assertNotIn("_partial_perms", full_boot["user"])

		for non_portal in ("/web/cutting/plans", "/web/sales", "/web/sales/production-orders"):
			self.assertNotIn("_partial_perms", web.get_boot(request_path=non_portal)["user"])

		with patch.object(frappe.get_user(), "build_permissions", side_effect=AssertionError("should not build full Desk perms")):
			portal_boot = web.get_boot(request_path="/web/sales/orders?tab=all")
		self.assertTrue(portal_boot["user"].get("_partial_perms"))
		self.assertIn("Item", portal_boot["user"]["can_read"])
		self.assertEqual(portal_boot["user"]["can_write"], [])

		hydrated = web.get_web_user_permissions()
		for key in ("can_read", "can_create", "can_write", "can_submit", "can_cancel", "can_delete"):
			self.assertEqual(hydrated[key], full_boot["user"][key])
