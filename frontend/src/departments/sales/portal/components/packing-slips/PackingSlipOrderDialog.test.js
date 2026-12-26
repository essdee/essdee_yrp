// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"
import { createApp, nextTick, ref, h } from "vue"
import PackingSlipOrderDialog from "./PackingSlipOrderDialog.vue"

vi.mock("@/components/detail/orders/OrderDetailDialog.vue", async () => {
 const { defineComponent, h } = await import("vue")
 const { useRouteDocument } = await import("@/composables/useRouteDocument")
 return { default: defineComponent({ setup() {
  const { name, isOpen, close } = useRouteDocument()
  return () => h("button", { onClick: close }, `${name.value}:${isOpen.value}`)
 } }) }
})

describe("packing slip originating order", () => {
 it("opens and closes the nested order without changing the packing-slip URL", async () => {
  const name = ref("ZZ-ORDER-1")
  const host = document.createElement("div")
  const before = location.href
  const app = createApp({ render: () => h(PackingSlipOrderDialog, { name: name.value, "onUpdate:name": (value) => { name.value = value } }) })
  app.mount(host)
  expect(host.textContent).toBe("ZZ-ORDER-1:true")
  host.querySelector("button").click()
  await nextTick()
  expect(name.value).toBe("")
  expect(location.href).toBe(before)
  app.unmount()
 })
})
