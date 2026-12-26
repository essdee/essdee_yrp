"""Tests for optional server-side partner boot injection on direct /web/sales loads."""

from unittest.mock import patch

import frappe
from frappe.tests.utils import FrappeTestCase

from essdee_yrp.www import web


class TestWebPartnerBoot(FrappeTestCase):
	def test_non_sales_routes_never_embed_partner_boot(self):
		for path in ("/web", "/web/", "/web/cutting/plans", "/web/sales-other"):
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
