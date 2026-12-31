import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import dialogSource from "@/components/ui/Dialog.vue?raw"
import toastSource from "@/components/ui/ToastHost.vue?raw"
import bottomNavSource from "@/components/layout/BottomNav.vue?raw"

const read = (name) => readFileSync(new URL(name, import.meta.url), "utf8")

describe("Fusion motion", () => {
	it("defines the Fusion motion tokens", () => {
		const tokens = read("./tokens.css")
		expect(tokens).toContain("--motion-normal: 180ms;")
		expect(tokens).toContain("--ease-standard: cubic-bezier(0.22, 1, 0.36, 1);")
		expect(tokens).toContain("--ease-overlay: cubic-bezier(0.19, 1, 0.22, 1);")
	})

	it("collapses every animation under reduced motion", () => {
		const css = read("./main.css").replace(/\s+/g, " ")
		expect(css).toContain(
			"@media (prefers-reduced-motion: reduce) { *, *::before, *::after { animation-duration: 0.01ms !important; transition-duration: 0.01ms !important; } }",
		)
	})

	it("defines the dialog, sheet, drawer, toast and overlay keyframes", () => {
		const css = read("./main.css")
		for (const name of ["fade-in", "fade-out", "dialog-in", "dialog-out", "sheet-up", "sheet-down", "drawer-in", "drawer-out", "toast-in", "toast-out", "overlay-in", "overlay-out"]) {
			expect(css).toContain(`@keyframes ${name} {`)
		}
		expect(css).toContain("--animate-overlay-in: overlay-in 300ms var(--ease-overlay);")
		expect(css).toContain("--animate-dialog-in: dialog-in var(--motion-normal) var(--ease-standard);")
	})

	it("animates the dialog overlay and content by Reka state", () => {
		expect(dialogSource).toContain("data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out")
		expect(dialogSource).toContain("md:data-[state=open]:animate-dialog-in md:data-[state=closed]:animate-dialog-out")
		expect(dialogSource).toContain("max-md:data-[state=open]:animate-dialog-sheet-in")
		expect(dialogSource).toContain("backdrop-blur-[2px]")
	})

	it("slides the filter drawer, More sheet and toasts", () => {
		expect(dialogSource).toContain("data-[state=open]:animate-drawer-in data-[state=closed]:animate-drawer-out")
		expect(bottomNavSource).toContain("data-[state=open]:animate-sheet-in data-[state=closed]:animate-sheet-out")
		expect(bottomNavSource).toContain("data-[state=open]:animate-backdrop-in data-[state=closed]:animate-backdrop-out")
		expect(toastSource).toContain("data-[state=open]:animate-toast-in data-[state=closed]:animate-toast-out")
	})
})
