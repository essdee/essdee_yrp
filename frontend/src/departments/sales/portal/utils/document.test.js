// @vitest-environment jsdom
import { expect, it, vi } from "vitest"
import { applyAppearance, applyBranding, getDensity, setDensity } from "./document"
vi.mock("./theme", () => ({ startTheme: vi.fn() }))
it("mount-time appearance and density changes survive blocked localStorage", () => {
	const get = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => { throw new DOMException("Blocked", "SecurityError") })
	const set = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new DOMException("Blocked", "SecurityError") })
	expect(() => applyAppearance()).not.toThrow()
	expect(getDensity()).toBe("compact")
	setDensity("comfortable")
	applyAppearance()
	expect(getDensity()).toBe("comfortable")
	get.mockRestore(); set.mockRestore()
})

it("defaults to compact without a saved choice and keeps a saved Comfortable choice", async () => {
	vi.resetModules()
	localStorage.clear()
	const fresh = await import("./document")
	fresh.applyAppearance()
	expect(fresh.getDensity()).toBe("compact")
	expect(localStorage.getItem("partner:density")).toBe(null)
	fresh.setDensity("comfortable")
	vi.resetModules()
	const reloaded = await import("./document")
	reloaded.applyAppearance()
	expect(reloaded.getDensity()).toBe("comfortable")
	localStorage.clear()
})

it("updates the page title and replaces or clears the configured favicon", () => {
	applyBranding({ appName: "ZZ Website", favicon: "/files/zz-favicon.png" })
	expect(document.title).toBe("ZZ Website")
	expect(document.querySelector("link[rel='icon']").getAttribute("href")).toBe("/files/zz-favicon.png")
	applyBranding({ appName: "ZZ Changed", favicon: "/files/zz-new.png" })
	expect(document.title).toBe("ZZ Changed")
	expect(document.querySelectorAll("link[rel='icon']")).toHaveLength(1)
	applyBranding({ appName: "Frappe", favicon: "" })
	expect(document.querySelector("link[rel='icon']")).toBeNull()
})
