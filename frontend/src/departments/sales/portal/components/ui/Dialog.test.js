// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import Dialog from "./Dialog.vue"

vi.mock("reka-ui", async (importOriginal) => {
	const actual = await importOriginal()
	const { h: renderEl } = await import("vue")
	const passthrough = (tag = "div") => ({
		setup: (_props, { attrs, slots }) => () => renderEl(tag, attrs, slots.default?.()),
	})
	return {
		...actual,
		DialogRoot: {
			props: ["open"],
			setup: (props, { slots }) => () => (props.open ? slots.default?.() : null),
		},
		DialogPortal: { setup: (_props, { slots }) => () => slots.default?.() },
		DialogOverlay: passthrough("div"),
		DialogContent: passthrough("div"),
		DialogTitle: passthrough("h2"),
		DialogDescription: passthrough("p"),
		DialogClose: passthrough("button"),
	}
})

let app, container

afterEach(() => {
	app?.unmount()
	container?.remove()
})

describe("Dialog mobile scroll layout", () => {
	it("uses dvh max-height, overflow-hidden shell, shrink-0 header/footer, and relative overscroll-contain body", async () => {
		container = document.createElement("div")
		document.body.append(container)
		app = createApp({
			render: () =>
				h(
					Dialog,
					{ open: true, title: "Test Dialog", size: "lg" },
					{
						default: () => h("p", "Body content"),
						actions: () => h("button", "Save"),
					},
				),
		})
		app.mount(container)
		await nextTick()

		const content = container.querySelector("[data-dialog-size='lg']")
		const header = content.querySelector("header")
		const body = content.querySelector("[data-dialog-body]")
		const footer = content.querySelector("footer")

		expect(content.className).toContain("overflow-hidden")
		expect(content.className).toContain("max-h-[95dvh]")
		expect(content.className).toContain("flex-col")
		expect(header.classList.contains("shrink-0")).toBe(true)
		expect(footer.classList.contains("shrink-0")).toBe(true)
		expect(body.classList.contains("relative")).toBe(true)
		expect(body.classList.contains("min-h-0")).toBe(true)
		expect(body.classList.contains("flex-1")).toBe(true)
		expect(body.classList.contains("overflow-y-auto")).toBe(true)
		expect(body.classList.contains("overscroll-contain")).toBe(true)
	})
})
