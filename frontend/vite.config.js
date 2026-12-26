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
		target: "es2015",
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
