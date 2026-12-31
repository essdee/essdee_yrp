// @vitest-environment jsdom
import { afterEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createMemoryHistory, createRouter, RouterView } from "vue-router"
import TemplateFormPage from "./TemplateFormPage.vue"
const api = vi.hoisted(() => ({ getTemplate: vi.fn(), updateTemplate: vi.fn(), updateTemplateCategorization: vi.fn(), createTemplate: vi.fn(), getMasterTemplate: vi.fn() }))
vi.mock("@/api/masters", async (importOriginal) => ({ ...await importOriginal(), ...api }))
vi.mock("@/stores/toast", () => ({ useToastStore: () => ({ show: vi.fn() }) }))
vi.mock("@/components/ui/LinkInput.vue", () => ({ default: { template: "<span />" } }))
vi.mock("@/components/ui/MultiLinkInput.vue", () => ({ default: {
 props: ["modelValue"], emits: ["update:modelValue"],
 template: `<button data-edit-tags @click="$emit('update:modelValue', ['Summer'])">{{ modelValue.join(', ') }}</button>`,
} }))
let app
const flush = async () => { for (let n = 0; n < 12; n++) await nextTick() }
afterEach(() => { app?.unmount(); vi.clearAllMocks() })
it("loads tags and saves tag-only edits through the categorization endpoint", async () => {
 const detail = { name: "Template", item_name: "Template", item_group: "Products", custom_size_range: "Range", custom_pieces_per_box: 5, custom_box_per_carton: 10, tags: ["Winter"], modified: "v1", permissions: { can_edit: true } }
 api.getTemplate.mockResolvedValue(detail)
 api.updateTemplateCategorization.mockResolvedValue({ ...detail, tags: ["Summer"], modified: "v2" })
 const router = createRouter({ history: createMemoryHistory(), routes: [
  { path: "/edit/:name", name: "template-edit", component: TemplateFormPage },
  { path: "/detail/:name", name: "products-detail", component: { template: "<div>Saved</div>" } },
  { path: "/masters", name: "masters", component: { template: "<div />" } },
 ] })
 await router.push("/edit/Template")
 const root = document.createElement("div")
 app = createApp({ render: () => h(RouterView) }).use(router)
 app.mount(root)
 await flush()
 expect(root.querySelector("[data-edit-tags]").textContent).toBe("Winter")
 root.querySelector("[data-edit-tags]").click()
 await flush()
 const save = [...root.querySelectorAll("button")].find((button) => button.textContent.trim() === "Save")
 save.click()
 await flush()
 expect(api.updateTemplateCategorization).toHaveBeenCalledWith("Template", "v1", { tags: ["Summer"] })
 expect(api.updateTemplate).not.toHaveBeenCalled()
})
