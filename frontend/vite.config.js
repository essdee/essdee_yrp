import { readFileSync } from "node:fs"
import { fileURLToPath, URL } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import vue from "@vitejs/plugin-vue"
import { defineConfig } from "vite"
import { salesPortalAccessPlugin } from "./salesPortalAccessPlugin.js"

/** Gives the dev page the <html> tag of `www/web.html`, which owns the White theme default. */
const sharedHtmlTag = {
	name: "shared-html-tag",
	transformIndexHtml(html) {
		const page = readFileSync(new URL("../essdee_yrp/www/web.html", import.meta.url), "utf8")
		return html.replace(/<html[^>]*>/, page.match(/<html[^>]*>/)[0])
	},
}

export default defineConfig({
	plugins: [vue(), tailwindcss(), salesPortalAccessPlugin(), sharedHtmlTag],
	resolve: {
		alias: {
			"@": fileURLToPath(new URL("./src/departments/sales/portal", import.meta.url)),
		},
	},
	server: {
		port: 8082,
	},
	build: {
		outDir: "../essdee_yrp/public/frontend",
		emptyOutDir: true,
		manifest: true,
		target: "es2015",
		// Keep JS at es2015 for existing /web browser support, while matching CSS lowering to the
		// browsers existing /web CSS already requires (:has(), color-mix(), :where(), dvh) so Vite 8's
		// LightningCSS does not triplicate :is(...) into -webkit-any / -moz-any rules (+36 KB in index.css).
		cssTarget: ["chrome111", "edge111", "firefox114", "safari16.4"],
		rolldownOptions: {
			output: {
				entryFileNames: "assets/essdee-[hash].js",
				chunkFileNames: "assets/[name]-[hash].js",
				assetFileNames: "assets/[name]-[hash].[ext]",
				codeSplitting: {
					includeDependenciesRecursively: false,
					groups: [
						{
							name: "sales-portal-access",
							priority: 35,
							test: (id) =>
								id.includes("virtual:sales-portal-access") ||
								/\/src\/departments\/sales\/portalAccessEvalCore\.js$/.test(id),
						},
						{
							name: "sales-portal-boot",
							priority: 30,
							test: (id) =>
								/\/src\/departments\/sales\/(portalBoot|portalAccessEval|portalCards)\.js$/.test(id) ||
								/\/src\/departments\/sales\/portal\/(stores\/boot|api\/errors)\.js$/.test(id),
						},
						{
							name: "sales-portal-core",
							priority: 20,
							test: (id) => {
								// Portal-only npm packages (never imported by non-Sales /web pages)
								if (/\/node_modules\/(@tanstack\/|@floating-ui\/|defu\/|aria-hidden\/)/.test(id)) return true
								if (
									/\/node_modules\/reka-ui\/dist\/(Dialog|Popover|Tooltip|Toast|Select|DismissableLayer|FocusScope|Presence|Primitive|Teleport|Portal|Popper|ConfigProvider|VisuallyHidden|Collection|RovingFocus|HoverCard|shared)\//.test(id) &&
									!/(date|Date|Calendar|Time)/.test(id)
								) {
									return true
								}
								if (/\/src\/departments\/sales\/(SalesPortalShell\.vue|portalGuard\.js|portalSession\.js)/.test(id)) return true
								if (/\/src\/departments\/sales\/portal\/pages\/WorkspacePage\.vue/.test(id)) return true
								if (/\/src\/departments\/sales\/portal\/(stores\/(session|toast)|api\/(client|notify)|auth\/)/.test(id)) return true
								if (/\/src\/departments\/sales\/portal\/(permissions\/|router\/(sales-route-names|fusion-state)|composables\/|realtime\/)/.test(id)) return true
								if (/\/src\/departments\/sales\/portal\/components\/(common|customer)\//.test(id)) return true
								if (/\/src\/departments\/sales\/portal\/config\/(status|workspaces\/(defaults|tabs)|lists\/defaults|reports\/defaults)\.js$/.test(id)) return true
								if (
									/\/src\/departments\/sales\/portal\/components\/list\//.test(id) &&
									!/(CategoryFilter|BackgroundListExport|ListCards)\.vue/.test(id)
								) {
									return true
								}
								if (
									/\/src\/departments\/sales\/portal\/components\/ui\//.test(id) &&
									!/(DateInput|LinkInput|MultiLinkInput|useLinkSearch)/.test(id)
								) {
									return true
								}
								if (
									/\/src\/departments\/sales\/portal\/utils\//.test(id) &&
									!/\/utils\/(export|html-sanitizer)\.js$/.test(id)
								) {
									return true
								}
								return false
							},
						},
					],
				},
			},
		},
	},
	test: {
		include: ["src/departments/sales/portal/**/*.test.js", "src/departments/sales/**/*.vitest.js"],
		environment: "node",
		testTimeout: 15_000,
	},
})
