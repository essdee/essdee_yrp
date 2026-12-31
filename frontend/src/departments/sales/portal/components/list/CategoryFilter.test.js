// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { getItemCategories } from "@/api/items"
import CategoryFilter from "./CategoryFilter.vue"
import { categoryFilter, toCategoryValues } from "./category-filter"
import { itemwiseReceivedReport } from "@/config/reports/itemwise-received"

const { pickers, emitters } = vi.hoisted(() => ({ pickers: [], emitters: [] }))
vi.mock("@/api/items", () => ({ getItemCategories: vi.fn() }))
vi.mock("@/components/ui/MultiLinkInput.vue", async () => {
	const { defineComponent, h } = await import("vue")
	const picker = defineComponent({
		props: ["label", "search", "modelValue"],
		emits: ["update:modelValue"],
		setup(props, { emit }) {
			pickers.push(props)
			emitters.push(emit)
			return () => h("p", { "data-category": props.label }, props.label)
		},
	})
	return { default: picker }
})
vi.mock("@/components/ui/LinkInput.vue", async () => await import("@/components/ui/MultiLinkInput.vue"))

let app = null
let root = null

async function mountFilter(onUpdate = () => {}, filter = {}) {
	root = document.createElement("div")
	app = createApp({ render: () => h(CategoryFilter, { filter, "onUpdate:modelValue": onUpdate }) })
	app.mount(root)
	await nextTick()
	await nextTick()
	return root
}

const gender = { name: "Gender", label: "Gender", type: "multiselect", values: [{ value: "Women", label: "Women" }, { value: "Men 1", label: "Men" }] }
const season = { name: "Season (Apparels)", label: "Season", type: "link", values: [{ value: "Summer", label: "Summer" }] }

describe("category filter", () => {
	afterEach(() => app?.unmount())

	it("shows one filter per category from the one items API, with no hard-coded categories", async () => {
		getItemCategories.mockResolvedValue([gender, season])
		await mountFilter()
		expect([...root.querySelectorAll("[data-category]")].map((node) => node.textContent)).toEqual(["Gender", "Season"])
		expect(getItemCategories).toHaveBeenCalledTimes(1)
	})

	it("searches a category's own values locally, by label or name", async () => {
		getItemCategories.mockResolvedValue([gender])
		await mountFilter()
		const { search } = pickers.at(-1)
		expect(await search("wmn")).toEqual([{ value: "Women", description: "" }])
		expect(await search("men")).toEqual([{ value: "Women", description: "" }, { value: "Men 1", description: "Men" }])
	})

	it("says so when no category is configured", async () => {
		getItemCategories.mockResolvedValue([])
		await mountFilter()
		expect(root.textContent).toContain("No filters configured")
	})

	it("says so when the request fails", async () => {
		getItemCategories.mockRejectedValue(new Error("Not permitted"))
		await mountFilter()
		expect(root.textContent).toContain("No filters configured")
	})

	it("keeps every category's value a list, also from a single-value picker", async () => {
		getItemCategories.mockResolvedValue([gender, season])
		const updates = []
		emitters.length = 0
		await mountFilter((value) => updates.push(value))
		const [onGender, onSeason] = emitters.slice(-2)
		onSeason("update:modelValue", "Summer")
		expect(updates.at(-1)).toEqual({ "Season (Apparels)": ["Summer"] })
		onGender("update:modelValue", ["Women", "Men 1"])
		onSeason("update:modelValue", "")
		expect(updates.at(-1)).toEqual({ Gender: ["Women", "Men 1"] })
	})

	it("reads one shape from the URL and shows several categories as a chip", () => {
		expect(toCategoryValues({ Gender: ["Women"], Season: "Summer", Fit: [], Bad: [1] })).toEqual({ Gender: ["Women"], Season: ["Summer"] })
		expect(categoryFilter.parse('{"Gender":"Women","Season":["AW 2023","SS 2024"]}')).toEqual({ Gender: ["Women"], Season: ["AW 2023", "SS 2024"] })
		expect(categoryFilter.parse('["Women"]')).toBeUndefined()
		expect(categoryFilter.format({ Gender: "Women", Season: ["AW 2023", "SS 2024"] })).toBe("Gender: Women; Season: AW 2023, SS 2024")
	})

	it("keeps both received-report category selections when metadata defaults to a link", async () => {
		getItemCategories.mockResolvedValue([season])
		const updates = []
		await mountFilter((value) => updates.push(value), itemwiseReceivedReport.filters.find((filter) => filter.fieldname === "categories"))
		expect(pickers.at(-1).modelValue).toEqual([])
		emitters.at(-1)("update:modelValue", ["Summer", "Winter"])
		await nextTick()
		expect(pickers.at(-1).modelValue).toEqual(["Summer", "Winter"])
		expect(updates.at(-1)).toEqual({ "Season (Apparels)": ["Summer", "Winter"] })
		emitters.at(-1)("update:modelValue", ["Winter"])
		await nextTick()
		expect(pickers.at(-1).modelValue).toEqual(["Winter"])
	})
})
