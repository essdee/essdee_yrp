// @vitest-environment jsdom
import { afterEach, expect, it } from "vitest"
import { createApp, nextTick } from "vue"
import { createPinia, setActivePinia } from "pinia"
import AppLogo from "./AppLogo.vue"
import { useBootStore } from "@/stores/boot"

let app
let host
afterEach(() => { app?.unmount(); host?.remove() })

it("uses the square splash image for the mark and falls back to the app logo", async () => {
	const pinia = createPinia()
	setActivePinia(pinia)
	const boot = useBootStore()
	boot.apply({ branding: { app_name: "ZZ Website", app_logo: "/files/app.png", splash_image: "/files/splash.png" } })
	host = document.createElement("div")
	document.body.append(host)
	app = createApp({ components: { AppLogo }, template: '<AppLogo variant="mark" />' })
	app.use(pinia).mount(host)
	expect(host.querySelector("img").getAttribute("src")).toBe("/files/splash.png")
	boot.apply({ branding: { app_name: "ZZ Website", app_logo: "/files/app.png" } })
	await nextTick()
	expect(host.querySelector("img").getAttribute("src")).toBe("/files/app.png")
})

it("uses the boot's website images for app and banner without an app-name fallback", async () => {
	const pinia = createPinia()
	setActivePinia(pinia)
	const boot = useBootStore()
	expect(boot.branding.appName).toBe("")
	boot.apply({ branding: { app_name: "ZZ Website", app_logo: "/files/app.png", banner_image: "/files/banner.png", splash_image: "/files/splash.png" } })
	host = document.createElement("div")
	document.body.append(host)
	app = createApp({ components: { AppLogo }, template: '<AppLogo /><AppLogo variant="banner" />' })
	app.use(pinia).mount(host)
	expect([...host.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual(["/files/app.png", "/files/banner.png"])
	expect([...host.querySelectorAll("img")].every((img) => img.alt === "ZZ Website")).toBe(true)
	boot.apply({ branding: { app_name: "ZZ Updated", app_logo: "/files/new.png" } })
	await nextTick()
	expect([...host.querySelectorAll("img")].map((img) => img.getAttribute("src"))).toEqual(Array(2).fill("/files/new.png"))
	host.querySelector("img").dispatchEvent(new Event("error"))
	await nextTick()
	expect(host.querySelectorAll("img")).toHaveLength(1)
	boot.branding.appLogo = "/files/recovered.png"
	await nextTick()
	expect(host.querySelectorAll("img")).toHaveLength(2)
})
