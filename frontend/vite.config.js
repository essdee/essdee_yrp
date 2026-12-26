import { fileURLToPath, URL } from "node:url"
import tailwindcss from "@tailwindcss/vite"
import vue from "@vitejs/plugin-vue"
import { defineConfig } from "vite"
import { salesPortalAccessPlugin } from "./salesPortalAccessPlugin.js"

export default defineConfig({
	plugins: [vue(), tailwindcss(), salesPortalAccessPlugin()],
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
							name: "sales-portal-boot",
							priority: 30,
							test: (id) =>
								/\/src\/departments\/sales\/(portalBoot|portalAccessEval|portalCards)\.js$/.test(id) ||
								/\/src\/departments\/sales\/portal\/(stores\/(boot|session|toast)|api\/(errors|client|notify)|auth\/)/.test(id),
						},
						{
							name: "sales-portal-ws-orders",
							priority: 25,
							test: (id) =>
								/\/src\/departments\/sales\/portal\/(config\/workspaces\/orders|config\/lists\/(orders|payment-commitments|cancellation)|api\/orders|config\/reports\/(order-|itemwise-)|components\/orders\/export)\.js$/.test(id),
						},
						{
							name: "sales-portal-ws-packing-slips",
							priority: 25,
							test: (id) =>
								/\/src\/departments\/sales\/portal\/(config\/workspaces\/packing-slips|config\/lists\/(packing-slips|pickup-manifests)|api\/packing-slips|config\/reports\/(daily-carton-count|datewise-item-packed)|components\/packing-slips\/status)\.js$/.test(id),
						},
						{
							name: "sales-portal-core",
							priority: 20,
							test: (id) => {
								// Portal-only npm packages (never imported by non-Sales /web pages)
								if (/\/node_modules\/(@tanstack\/|@floating-ui\/|defu\/|aria-hidden\/)/.test(id)) return true
								if (/\/node_modules\/reka-ui\//.test(id) && !/(Date|Calendar|TimeField|\/index\.js$)/.test(id)) return true
								if (/\/src\/departments\/sales\/(SalesPortalShell\.vue|portalGuard\.js|salesPortalPrefetch\.js|portalListPrefetch\.js)/.test(id)) return true
								if (/\/src\/departments\/sales\/portal\/pages\/WorkspacePage\.vue/.test(id)) return true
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
