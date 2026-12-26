// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest"
import { createApp, h, nextTick, reactive } from "vue"
import PackingSlipPrintHeader from "./PackingSlipPrintHeader.vue"

const apps = []
afterEach(() => { apps.splice(0).forEach((app) => app.unmount()); document.body.innerHTML = "" })

async function mount(detail, letterHead = "") {
 const host = document.createElement("div")
 document.body.append(host)
 const app = createApp(PackingSlipPrintHeader, { detail, letterHead })
 apps.push(app)
 app.mount(host)
 await nextTick()
 return host
}

const detail = { name: "ZZ-PS-1", revision: 2, radio: 7, points: 123, status: "Delivered", deliver_to: "ZZ Customer\n1 Test Street", posting_date: "2026-01-02" }
describe("packing document header parity", () => {
 it("shows historical revision, radio, delivery address and earned points", async () => {
  const host = await mount(detail)
  expect(host.textContent).toContain("ZZ-PS-1 (rev-2)")
  expect(host.querySelector("[data-radio]").textContent).toBe("7")
  expect(host.querySelector("[data-points]").textContent).toBe("Points 123")
  expect(host.querySelector("[data-deliver-to]").textContent).toContain("1 Test Street")
 })
 it("keeps configured table rows and isolated CSS without executable markup", async () => {
  const host = await mount(detail, '<tr><td style="color:purple" onclick="bad()">Configured header</td></tr><style>td{font-size:20px}</style><script>bad()</script>')
  const shadow = host.querySelector("[data-letter-head]").shadowRoot
  expect(shadow.querySelector("table td").textContent).toBe("Configured header")
  expect(shadow.innerHTML).toContain("font-size:20px")
  expect(shadow.innerHTML).not.toContain("bad()")
  expect(document.querySelector("style")).toBeNull()
 })
 it("shows points only at dispatch or delivery, and only when nonzero", async () => {
  expect((await mount({ ...detail, status: "Draft" })).querySelector("[data-points]")).toBeNull()
  expect((await mount({ ...detail, points: 0 })).querySelector("[data-points]")).toBeNull()
 })
})

it("renders and updates the API letter head in isolation, removing executable HTML", async () => {
	const props = reactive({
		detail: { name: "ZZ Packing Slip", posting_date: "2026-10-19", order_type: "Primary", deliver_to: "ZZ Customer" },
		letterHead: '<div>ZZ Company<img src="/files/zz-logo.png" onerror="alert(1)"></div><style>div {color: red}</style><script>alert(1)</script>',
	})
	const host = document.createElement("div")
	document.body.append(host)
	const app = createApp({ render: () => h(PackingSlipPrintHeader, props) })
	try {
		app.mount(host)
		await nextTick()
		const header = host.querySelector("[data-letter-head]").shadowRoot
		expect(header.textContent).toContain("ZZ Company")
		expect(header.querySelector("img").getAttribute("src")).toBe("/files/zz-logo.png")
		expect(header.querySelector("img").hasAttribute("onerror")).toBe(false)
		expect(header.querySelector("script")).toBeNull()
		expect(header.querySelectorAll("style").length).toBeGreaterThan(1)
		props.letterHead = "<p>ZZ Changed Header</p>"
		await nextTick()
		expect(header.textContent).toContain("ZZ Changed Header")
		expect(header.querySelector("img")).toBeNull()
		props.letterHead = ""
		await nextTick()
		expect(host.querySelector("[data-letter-head]")).toBeNull()
	} finally {
		app.unmount()
		host.remove()
	}
})
