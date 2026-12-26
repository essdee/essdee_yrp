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
		rollupOptions: {
			output: {
				entryFileNames: "assets/essdee-[hash].js",
				chunkFileNames: "assets/[name]-[hash].js",
				assetFileNames: "assets/[name]-[hash].[ext]",
			},
		},
	},
	test: {
		include: ["src/departments/sales/portal/**/*.test.js", "src/departments/sales/**/*.vitest.js"],
		environment: "node",
		testTimeout: 15_000,
	},
})
