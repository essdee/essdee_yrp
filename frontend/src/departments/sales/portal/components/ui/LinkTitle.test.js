// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest"
import { createApp, h, nextTick, reactive } from "vue"
import { createPinia, setActivePinia } from "pinia"
import { call } from "@/api/client"
import { useBootStore } from "@/stores/boot"
import FieldGrid from "@/components/detail/FieldGrid.vue"
import ListCell from "@/components/list/ListCell.vue"
import { formatCell } from "@/components/list/format"
import PackingSlipPreview from "@/components/order-process/PackingSlipPreview.vue"
import ReportTable from "@/components/report/ReportTable.vue"
import { toViewColumns } from "@/components/report/view"
import { getStockEntryFields, getSourceChanges } from "@/components/stock/stock"
import { getFields } from "@/components/return-goods/return-goods"
import { packingSlipsList } from "@/config/lists/packing-slips"
import { stockEntriesList } from "@/config/lists/stock-entries"
import { returnGoodsList } from "@/config/lists/return-goods"
import { toTable } from "@/utils/export"
import { setLinkTitle } from "./link-search"
import LinkInput from "./LinkInput.vue"
import LinkTitle from "./LinkTitle.vue"

vi.mock("@/api/client", async (importOriginal) => ({ ...await importOriginal(), call: vi.fn() }))
let app, pinia
const flush = async () => { await new Promise((resolve) => setTimeout(resolve)); await nextTick() }
beforeEach(() => {
	pinia = createPinia()
	setActivePinia(pinia)
	useBootStore().linkTitleDoctypes = ["Warehouse"]
	call.mockReset()
})
afterEach(() => { app?.unmount(); vi.unstubAllGlobals() })
function mount(component, props) {
	const root = document.createElement("div")
	app = createApp({ render: () => h(component, props) }).use(pinia)
	app.mount(root)
	return root
}

it("reads the standard title once for repeated warehouse cells and reacts to a new ID", async () => {
	call.mockResolvedValueOnce("Location 1 (Tirupur)").mockResolvedValueOnce("Location 2 (Chengapalli)")
	const props = reactive({ doctype: "Warehouse", value: "ZZ-WH-CELLS" })
	const root = mount({ render: () => h("div", [h(LinkTitle, props), h(LinkTitle, props)]) })
	await flush()
	expect(root.textContent).toBe("Location 1 (Tirupur)Location 1 (Tirupur)")
	expect(call).toHaveBeenCalledTimes(1)
	props.value = "ZZ-WH-CHANGED"
	await flush()
	expect(root.textContent).toBe("Location 2 (Chengapalli)Location 2 (Chengapalli)")
	expect(call).toHaveBeenCalledTimes(2)
})

it("keeps IDs for unreadable or non-title records and a dash for empty values", async () => {
	call.mockRejectedValue(new Error("Denied"))
	const props = reactive({ doctype: "Warehouse", value: "ZZ-WH-DENIED" })
	const root = mount(LinkTitle, props)
	await flush()
	expect(root.textContent).toBe("ZZ-WH-DENIED")
	props.value = ""
	await flush()
	expect(root.textContent).toBe("-")
	props.doctype = "Sales Partner"
	props.value = "ZZ Partner"
	await flush()
	expect(root.textContent).toBe("ZZ Partner")
	expect(call).toHaveBeenCalledTimes(1)
})

it("shows warehouse names in Dispatch From inputs without changing the stored value", async () => {
	call.mockResolvedValue("Location 1 (Tirupur)")
	const props = reactive({ doctype: "Warehouse", modelValue: "ZZ-WH-INPUT", label: "Dispatch From" })
	const root = mount(LinkInput, props)
	await flush()
	expect(root.querySelector("input").value).toBe("Location 1 (Tirupur)")
	expect(props.modelValue).toBe("ZZ-WH-INPUT")
})

it("renders packing, stock and return list columns and exports from the shared title cache", async () => {
	setLinkTitle("Warehouse", "ZZ-WH-LISTS", "Ironing And Packing Chengapalli")
	for (const config of [packingSlipsList, stockEntriesList, returnGoodsList]) {
		const column = config.columns.find((column) => ["warehouse", "set_warehouse"].includes(column.fieldname))
		expect(column).toMatchObject({ type: "link", doctype: "Warehouse" })
		const row = { [column.fieldname]: "ZZ-WH-LISTS" }
		expect(formatCell(column, row)).toBe("Ironing And Packing Chengapalli")
		expect(toTable([column], [row]).rows).toEqual([["Ironing And Packing Chengapalli"]])
	}
	const column = packingSlipsList.columns.find((column) => column.fieldname === "set_warehouse")
	const root = mount(ListCell, { column, row: { set_warehouse: "ZZ-WH-LISTS" } })
	await flush()
	expect(root.textContent).toBe("Ironing And Packing Chengapalli")
})

it("renders stock and return warehouse facts through the same title path", async () => {
	setLinkTitle("Warehouse", "ZZ-WH-FACTS", "Location 5 (Quarantine)")
	const stock = getStockEntryFields({ warehouse: "ZZ-WH-FACTS" }).find((field) => field.label === "Warehouse")
	const returned = getFields({ warehouse: "ZZ-WH-FACTS" }).find((field) => field.label === "Warehouse")
	expect(stock).toMatchObject({ type: "link", doctype: "Warehouse" })
	expect(returned).toMatchObject({ type: "link", doctype: "Warehouse" })
	const root = mount(FieldGrid, { fields: [stock] })
	await flush()
	expect(root.textContent).toContain("Location 5 (Quarantine)")
	expect(getSourceChanges({ warehouse: "ZZ-WH-FACTS" }, { warehouse: "" })).toEqual(["Warehouse: - → Location 5 (Quarantine)"])
})

it("keeps backend report warehouse Link metadata and renders the title", async () => {
	call.mockResolvedValue("Accessory Store Tirupur Quanrantine")
	const [column] = toViewColumns([{ fieldname: "warehouse", label: "Warehouse", type: "link", options: "Warehouse" }])
	vi.stubGlobal("ResizeObserver", class { observe() {} disconnect() {} })
	const root = mount(ReportTable, { columns: [column], rowCount: 1, version: 1, filters: {}, fetchRows: async () => [{ position: 0, values: { warehouse: "ZZ-WH-REPORT" } }] })
	await flush()
	expect(root.querySelector("[data-link-title]").textContent).toBe("Accessory Store Tirupur Quanrantine")
})

it("renders the pre-creation packing preview Dispatch From through the shared title path", async () => {
	call.mockResolvedValue("Location 2 (Chengapalli)")
	const root = mount(PackingSlipPreview, { form: { dispatchLocation: "ZZ-WH-PREVIEW" }, totalBoxes: 12 })
	await flush()
	expect(root.querySelector("footer [data-link-title]").textContent).toBe("Location 2 (Chengapalli)")
})
