import { defineStore } from "pinia"
import { parseFrappeError } from "@/api/errors"

const BOOT_METHOD = "/api/method/essdee_yrp_partner.api.boot.get_boot"
const CSRF_CHANNEL = "partner:csrf"

const csrfChannel =
	typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(CSRF_CHANNEL)

function hostCsrfToken() {
	return globalThis.window?.csrf_token || globalThis.window?.frappe?.csrf_token || ""
}

function syncHostCsrfToken(token) {
	if (!token || !globalThis.window) return
	globalThis.window.csrf_token = token
	if (globalThis.window.frappe) globalThis.window.frappe.csrf_token = token
}

export const useBootStore = defineStore("boot", {
	state: () => ({
		siteName: "",
		user: "Guest",
		fullName: "",
		isGuest: true,
		isDeveloperMode: false,
		branding: { appName: "", appLogo: "", bannerImage: "", splashImage: "", favicon: "" },
		csrfToken: hostCsrfToken(),
		permissions: {},
		reports: [],
		isInternal: false,
		defaultStockWarehouse: null,
		policy: [],
		landing: "/",
		roles: [],
		printCss: "",
		socket: null,
		linkTitleDoctypes: [],
		hasNewsLetters: false,
		canOpenRelay: false,
	}),
	actions: {
		apply(boot) {
			this.siteName = boot.site_name
			this.user = boot.user
			this.fullName = boot.full_name ?? ""
			this.isGuest = boot.is_guest
			this.isDeveloperMode = Boolean(boot.developer_mode)
			this.setCsrfToken(boot.csrf_token)
			this.branding = {
				appName: boot.branding.app_name,
				appLogo: boot.branding.app_logo,
				bannerImage: boot.branding.banner_image ?? "",
				splashImage: boot.branding.splash_image ?? "",
				favicon: boot.branding.favicon,
			}
			this.permissions = boot.permissions ?? {}
			this.reports = boot.reports ?? []
			this.isInternal = Boolean(boot.is_internal)
			this.defaultStockWarehouse = boot.default_stock_warehouse ?? null
			this.policy = boot.policy ?? []
			this.landing = boot.landing || "/"
			this.roles = boot.roles ?? []
			this.printCss = boot.print_css ?? ""
			this.socket = boot.socket ?? null
			this.linkTitleDoctypes = boot.link_title_doctypes ?? []
			this.hasNewsLetters = Boolean(boot.has_news_letters)
			this.canOpenRelay = Boolean(boot.can_open_relay)
		},
		setCsrfToken(token, { broadcast = true } = {}) {
			if (!token || token === this.csrfToken) return
			this.csrfToken = token
			syncHostCsrfToken(token)
			if (broadcast) csrfChannel?.postMessage(token)
		},
		listenForCsrfToken() {
			csrfChannel?.addEventListener("message", (event) =>
				this.setCsrfToken(event.data, { broadcast: false }),
			)
		},
		async refresh() {
			const response = await fetch(BOOT_METHOD, { headers: { Accept: "application/json" } })
			const body = await response.json().catch(() => ({}))
			if (!response.ok) throw parseFrappeError({ status: response.status, body })
			this.apply(body.message)
		},
		async load() {
			this.listenForCsrfToken()
			if (window.partnerBoot) this.apply(window.partnerBoot)
			else await this.refresh()
		},
	},
})
