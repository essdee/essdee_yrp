// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createPinia } from "pinia"
import { createApp, h, nextTick, ref } from "vue"
import { RouterView, createMemoryHistory, createRouter } from "vue-router"
import ListView from "./ListView.vue"
import { validateListConfig } from "./query"
import { customersList } from "@/config/lists/customers"
import { packingSlipsList } from "@/config/lists/packing-slips"
import { stockEntriesList } from "@/config/lists/stock-entries"
import { pickupManifestsList } from "@/config/lists/pickup-manifests"

vi.mock("@/utils/export", () => ({ downloadTable: vi.fn() }))
import { downloadTable } from "@/utils/export"

vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))
vi.mock("@/composables/useMediaQuery", () => ({ useMediaQuery: () => ref(true) }))
const live = vi.hoisted(() => ({ doctypes: [], onChange: null }))
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: (doctype, onChange) => { live.doctypes.push(doctype); live.onChange = onChange } }))

const tab = { key: "all", label: "All", api: vi.fn(), count: vi.fn() }
const config = validateListConfig({
	key: "orders",
	doctype: "YRP Order",
	label: "Orders",
	tabs: [tab],
	filters: [],
	columns: [{ fieldname: "name", label: "Order" }],
	sort: { fieldname: "creation", order: "desc" },
	refresh: true,
})
const rows = (count) => Array.from({ length: count }, (_, index) => ({ name: `ORD-${index}` }))
let app = null

async function mountList(listConfig = config, location = "/orders") {
	const router = createRouter({
		history: createMemoryHistory(),
		routes: [{ path: "/orders", component: { render: () => h(ListView, { config: listConfig, embedded: true }) }, meta: { list: { key: listConfig.key } } }],
	})
	await router.push(location)
	const root = document.createElement("div")
	app = createApp({ render: () => h(RouterView) }).use(createPinia()).use(router)
	app.mount(root)
	await flush()
	return root
}

async function flush() {
	for (let step = 0; step < 5; step += 1) await nextTick()
	await new Promise((resolve) => setTimeout(resolve))
}

describe("list view", () => {
	it("keeps legacy lazy-report rows while updating the sort indicator", async () => {
		tab.api.mockResolvedValue([{ name: "INV-10" }, { name: "INV-2" }])
		const root = await mountList({
			...config,
			sortIndicatorOnly: true,
			columns: [{ fieldname: "name", label: "ID", sortable: true }],
			export: { searched: true },
		})
		const calls = tab.api.mock.calls.length
		root.querySelector("th button").click()
		await flush()
		expect([...root.querySelectorAll("tbody tr")].map((row) => row.textContent)).toEqual(["INV-10", "INV-2"])
		expect(root.querySelector("th[data-column=name]").getAttribute("aria-sort")).toBe("ascending")
		root.querySelector("[data-export-format='xlsx']").click()
		await flush()
		expect(downloadTable).toHaveBeenLastCalledWith(expect.objectContaining({
			rows: [{ name: "INV-10" }, { name: "INV-2" }],
		}))
		root.querySelector("th button").click()
		await flush()
		expect([...root.querySelectorAll("tbody tr")].map((row) => row.textContent)).toEqual(["INV-10", "INV-2"])
		expect(tab.api).toHaveBeenCalledTimes(calls)
	})

	it("re-reads a live list when its doctype changes elsewhere, and only live lists listen", async () => {
		live.doctypes = []
		await mountList()
		expect(live.doctypes).toEqual([])
		app.unmount()
		await mountList({ ...config, live: true })
		expect(live.doctypes).toEqual(["YRP Order"])
		const calls = tab.api.mock.calls.length
		live.onChange()
		await flush()
		expect(tab.api.mock.calls.length).toBe(calls + 1)
	})

	beforeEach(() => {
		tab.api.mockReset().mockResolvedValue(rows(20))
		tab.count.mockReset().mockResolvedValue(45)
		vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("lists read only through their list API")))
	})
	afterEach(() => {
		app?.unmount()
		vi.unstubAllGlobals()
		vi.restoreAllMocks()
	})

	it.each([false, true])("keeps loaded rows after a failed refresh only when opted in: %s", async (keepRowsOnError) => {
		const root = await mountList({ ...config, keepRowsOnError })
		tab.api.mockRejectedValueOnce(new Error("Network Error"))
		root.querySelector('[aria-label="Reload"]').click()
		await flush()
		expect(root.textContent.includes("ORD-0")).toBe(keepRowsOnError)
		expect(root.textContent.includes("Could not load orders")).toBe(!keepRowsOnError)
		root.querySelector('[aria-label="Reload"]').click()
		await flush()
		expect(root.textContent).toContain("ORD-0")
		expect(root.textContent).not.toContain("Could not load orders")
	})

	it("keeps Stock Entries visible through a failed refresh and recovery", async () => {
		const root = await mountList({ ...stockEntriesList, tabs: [tab] })
		tab.api.mockRejectedValueOnce(new Error("Network Error"))
		root.querySelector('[aria-label="Reload"]').click()
		await flush()
		expect(root.textContent).toContain("ORD-0")
		expect(root.textContent).not.toContain("Could not load stock entries")
		tab.api.mockResolvedValueOnce([{ name: "RECOVERED-ENTRY" }])
		root.querySelector('[aria-label="Reload"]').click()
		await flush()
		expect(root.textContent).toContain("RECOVERED-ENTRY")
	})

	it("keeps manifest values visible on failure and refreshes them on retry", async () => {
		tab.api.mockResolvedValueOnce([{ name: "PUM-LOCAL", total_no_of_cartons: 4, status: "Draft" }])
		const root = await mountList({ ...pickupManifestsList, tabs: [tab] })
		tab.api.mockRejectedValueOnce(new Error("Network Error"))
		root.querySelector('[aria-label="Reload"]').click()
		await flush()
		expect(root.textContent).toContain("PUM-LOCAL")
		expect(root.textContent).toContain("Draft")
		expect(root.textContent).not.toContain("Could not load pickup manifests")
		tab.api.mockResolvedValueOnce([{ name: "PUM-LOCAL", total_no_of_cartons: 4, status: "Dispatched" }])
		root.querySelector('[aria-label="Reload"]').click()
		await flush()
		expect(root.textContent).toContain("Dispatched")
	})

	it("keeps packing slip page counts and cartons while searching loaded rows", async () => {
		tab.api.mockResolvedValue([{ name: "SLIP-A", no_of_cartons: 3 }, { name: "SLIP-B", no_of_cartons: 7 }])
		tab.count.mockResolvedValue(2)
		const root = await mountList({ ...packingSlipsList, tabs: [tab], export: { ...packingSlipsList.export, access: undefined } })
		const input = root.querySelector('input[placeholder="Search loaded packing slips"]')
		for (const value of ["SLIP-A", "no-match", ""]) {
			input.value = value
			input.dispatchEvent(new Event("input"))
			await flush()
			const footer = root.querySelector("[data-list-totals]").textContent
			expect(footer).toContain("2 of 2")
			expect(footer).toContain("10")
			const exportButton = root.querySelector("[data-export-format='xlsx']")
			expect(exportButton.disabled).toBe(false)
			exportButton.click()
			await flush()
			expect(downloadTable.mock.lastCall[0].rows).toHaveLength(2)
		}
	})

	it("reads rows and the count only through the tab's list API, with the paginator shown", async () => {
		const root = await mountList()

		expect(tab.api).toHaveBeenCalledTimes(1)
		expect(tab.api.mock.calls[0][0]).toEqual({ filters: [], order_by: "creation desc", start: 0, page_length: 20 })
		expect(tab.count).toHaveBeenCalledTimes(1)
		expect(fetch).not.toHaveBeenCalled()
		expect(root.querySelector("[data-list-count]").textContent).toContain("45")
	})

	it("keeps legacy local list filters in memory and resets them on remount", async () => {
		const localConfig = { ...config, localState: true, filterBar: true, filters: [{ fieldname: "customer", label: "Customer", type: "data" }] }
		const root = await mountList(localConfig, "/orders?customer=OLD")
		expect(tab.api.mock.calls[0][0].filters).toEqual([])
		const input = root.querySelector('input[placeholder="Customer"]')
		input.value = "Current"
		input.dispatchEvent(new Event("input"))
		await flush()
		root.querySelector("[data-filter-bar]").dispatchEvent(new Event("submit"))
		await flush()
		expect(tab.api.mock.lastCall[0].filters).toEqual([["customer", "like", "%Current%"]])
		app.unmount()
		await mountList(localConfig)
		expect(tab.api.mock.lastCall[0].filters).toEqual([])
	})

	it("reloads a legacy local list from page one and refreshes its count", async () => {
		const root = await mountList({ ...config, localState: true })
		root.querySelector('[aria-label="Next page"]').click()
		await flush()
		expect(tab.api.mock.lastCall[0].start).toBe(20)
		const counts = tab.count.mock.calls.length
		root.querySelector('[aria-label="Reload"]').click()
		await flush()
		expect(tab.api.mock.lastCall[0].start).toBe(0)
		expect(tab.count.mock.calls.length).toBe(counts + 1)
	})

	it("resets Masters customer filters on remount instead of restoring URL filters", async () => {
		const customers = validateListConfig({ ...customersList, tabs: [tab] })
		const location = "/orders?name=GAYATRI%20HOSIERY&default_sales_partner=ATAL"
		const root = await mountList(customers, location)
		expect(tab.api.mock.lastCall[0].filters).toEqual([["disabled", "=", 0]])
		const input = root.querySelector('input[placeholder="Customer Name"]')
		input.value = "GAYATRI"
		input.dispatchEvent(new Event("input"))
		await flush()
		root.querySelector("[data-filter-bar]").dispatchEvent(new Event("submit"))
		await flush()
		expect(tab.api.mock.lastCall[0].filters).toContainEqual(["customer_name", "like", "%GAYATRI%"])
		app.unmount()
		await mountList(customers, location)
		expect(tab.api.mock.lastCall[0].filters).toEqual([["disabled", "=", 0]])
	})

	it("keeps customer substring search on the loaded page and preserves its footer count", async () => {
		tab.api.mockResolvedValue([{ name: "C-1", customer_name: "PARWATI", city: "Salem" }, { name: "C-2", customer_name: "Other", city: "Erode" }])
		const root = await mountList({ ...config, searchFields: ["name", "customer_name", "city"], totals: [], pageLengths: [2], countUpperBound: 0, footerCount: "name", footerLoadedCount: true })
		const input = root.querySelector("input[type=search]")
		input.value = " PAR "
		input.dispatchEvent(new Event("input"))
		await flush()
		expect(root.textContent).toContain("C-1")
		expect(root.textContent).not.toContain("C-2")
		expect(root.querySelector("[data-list-totals]").textContent).toContain("2 of 45")
		input.value = "slm"
		input.dispatchEvent(new Event("input"))
		await flush()
		expect(root.textContent).not.toContain("C-1")
		expect(tab.api).toHaveBeenCalledTimes(1)
		expect(tab.count).toHaveBeenCalledTimes(1)
	})

	it("keeps loaded product totals while local search hides rows", async () => {
		tab.api.mockResolvedValue([{ name: "SMP-1", total_pieces: 4 }, { name: "SMP-2", total_pieces: 9 }])
		const root = await mountList({ ...config, columns: [{ fieldname: "name", label: "ID" }, { fieldname: "total_pieces", label: "Pieces", type: "int" }], totals: [{ fieldname: "total_pieces", label: "", type: "int" }], footerCount: "name", footerLoadedCount: true, totalsLoadedRows: true, pageLengths: [2], countUpperBound: 0 })
		const input = root.querySelector("input[type=search]")
		for (const value of ["SMP-1", "no-match", ""]) {
			input.value = value
			input.dispatchEvent(new Event("input"))
			await flush()
			expect(root.querySelector("[data-list-totals]").textContent).toContain("2 of 45")
			expect(root.querySelector("[data-list-totals]").textContent).toContain("13")
		}
		expect(tab.api).toHaveBeenCalledTimes(1)
	})

	it("debounces backend search and displays its results without filtering the loaded page", async () => {
		const root = await mountList({ ...config, serverSearch: true })
		const input = root.querySelector("input[type=search]")
		input.value = "remote"
		input.dispatchEvent(new Event("input"))
		await flush()
		expect(tab.api).toHaveBeenCalledTimes(1)
		tab.api.mockResolvedValue(Array.from({ length: 20 }, (_, index) => ({ name: `MATCH-FROM-ANOTHER-PAGE-${index}` })))
		await new Promise((resolve) => setTimeout(resolve, 330))
		await flush()
		expect(tab.api).toHaveBeenLastCalledWith(expect.objectContaining({ search: "remote", start: 0 }), expect.anything())
		expect(tab.count).toHaveBeenLastCalledWith(expect.objectContaining({ search: "remote" }), expect.anything())
		expect(root.textContent).toContain("MATCH-FROM-ANOTHER-PAGE")
	})

	it("coalesces rapid typing at 300ms, ignores stale responses, keeps pagination search, and reloads page 1 on clear", async () => {
		vi.useFakeTimers()
		const tick = async () => {
			for (let step = 0; step < 6; step += 1) await nextTick()
			await Promise.resolve()
			await Promise.resolve()
		}
		try {
			const router = createRouter({
				history: createMemoryHistory(),
				routes: [{ path: "/orders", component: { render: () => h(ListView, { config: { ...config, serverSearch: true, searchDebounceMs: 300 }, embedded: true }) }, meta: { list: { key: config.key } } }],
			})
			await router.push("/orders")
			const root = document.createElement("div")
			app = createApp({ render: () => h(RouterView) }).use(createPinia()).use(router)
			app.mount(root)
			await tick()
			expect(tab.api).toHaveBeenCalledTimes(1)

			// Navigate to page 2 first so we prove search resets pagination to page 1 (start: 0)
			root.querySelector("[aria-label='Next page']").click()
			await tick()
			expect(tab.api).toHaveBeenLastCalledWith(expect.objectContaining({ start: 20, search: "" }), expect.anything())
			expect(tab.api).toHaveBeenCalledTimes(2)

			const input = root.querySelector("input[type=search]")
			// Rapid typing within 300ms triggers 0 calls before 300ms and coalesces to 1 call at 300ms
			for (const val of ["h", "ho", "ho lap", "ho laptop"]) {
				input.value = val
				input.dispatchEvent(new Event("input"))
				await tick()
				vi.advanceTimersByTime(100)
			}
			// 100ms elapsed since last keystroke -> still 0 new calls
			expect(tab.api).toHaveBeenCalledTimes(2)
			vi.advanceTimersByTime(199)
			await tick()
			expect(tab.api).toHaveBeenCalledTimes(2)

			// Slow first search promise (stale) vs faster second search promise
			let resolveFirst
			tab.api.mockImplementationOnce(() => new Promise((resolve) => { resolveFirst = resolve }))
			vi.advanceTimersByTime(1)
			await tick()
			expect(tab.api).toHaveBeenCalledTimes(3)
			expect(tab.api).toHaveBeenLastCalledWith(expect.objectContaining({ search: "ho laptop", start: 0 }), expect.anything())

			// User refines search before first response arrives -> second resolves with match beyond page 1
			tab.api.mockResolvedValueOnce(Array.from({ length: 20 }, (_, i) => ({ name: `HO-SAMP-FA-M-${320 + i}` })))
			tab.count.mockResolvedValueOnce(25)
			input.value = "HO-SAMP-FA-M-329"
			input.dispatchEvent(new Event("input"))
			await tick()
			vi.advanceTimersByTime(300)
			await tick()
			expect(tab.api).toHaveBeenCalledTimes(4)
			expect(tab.api).toHaveBeenLastCalledWith(expect.objectContaining({ search: "HO-SAMP-FA-M-329", start: 0 }), expect.anything())
			expect(root.textContent).toContain("HO-SAMP-FA-M-329")

			// Stale earlier response resolves late -> MUST NOT overwrite newer results!
			resolveFirst([{ name: "STALE-OLD-RESULT" }])
			await tick()
			expect(root.textContent).toContain("HO-SAMP-FA-M-329")
			expect(root.textContent).not.toContain("STALE-OLD-RESULT")

			// Next page keeps active search term
			tab.api.mockResolvedValueOnce([{ name: "HO-SAMP-PAGE-2" }])
			root.querySelector("[aria-label='Next page']").click()
			await tick()
			expect(tab.api).toHaveBeenLastCalledWith(expect.objectContaining({ search: "HO-SAMP-FA-M-329", start: 20 }), expect.anything())

			// Clearing search cancels pending timer and cleanly reloads unfiltered page 1
			tab.api.mockResolvedValueOnce(rows(20))
			input.value = ""
			input.dispatchEvent(new Event("input"))
			await tick()
			vi.advanceTimersByTime(0)
			await tick()
			expect(tab.api).toHaveBeenLastCalledWith(expect.objectContaining({ search: "", start: 0 }), expect.anything())
			expect(root.textContent).toContain("ORD-0")
		} finally {
			vi.useRealTimers()
		}
	})

	it("loads an unpaged tab whole: no paginator, a virtual body and search over every row", async () => {
		tab.api.mockResolvedValue(rows(616))
		vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} })
		vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(440)
		const root = await mountList({ ...config, searchAllValues: true, tabs: [{ ...tab, unpaged: true }] })

		expect(tab.api.mock.calls[0][0]).toMatchObject({ start: 0, page_length: 0 })
		expect(root.querySelector("[aria-label='Next page']")).toBeNull()
		const shown = root.querySelectorAll("tbody tr[data-index]").length
		expect(shown).toBeGreaterThan(0)
		expect(shown).toBeLessThan(50)

		const input = root.querySelector("input[type=search]")
		input.value = "ORD-615"
		input.dispatchEvent(new Event("input"))
		await flush()
		expect([...root.querySelectorAll("tbody tr[data-index]")].map((row) => row.textContent.trim())).toEqual(["ORD-615"])
	})

	it("starts the config's prefetch with the clicked row before its detail route opens", async () => {
		const prefetch = vi.fn()
		const root = await mountList({ ...config, prefetch, rowRoute: () => ({ path: "/orders" }) })
		root.querySelectorAll("tbody tr")[2].click()
		expect(prefetch).toHaveBeenCalledWith({ name: "ORD-2" })
	})

	it("keeps the row route's own query, such as the price list a Prices row opens", async () => {
		tab.api.mockResolvedValue(rows(3))
		const rowRoute = (row) => ({ path: "/orders", query: { tab: "prices", price_list: row.name } })
		const root = await mountList({ ...config, rowRoute }, "/orders?tab=prices&page=2")
		root.querySelectorAll("tbody tr")[1].click()
		await flush()
		expect(app.config.globalProperties.$route.query).toEqual({ tab: "prices", page: "2", price_list: "ORD-1" })
	})

	it("shows Fusion's search box above the list and no column filter row", async () => {
		const root = await mountList()

		expect(root.querySelector("input[type=search]")).not.toBeNull()
		expect(root.querySelector("[data-list-filter-row], [data-column-filter]")).toBeNull()
	})

	it("fuzzy-searches every value of a row with `searchAllValues`", async () => {
		tab.api.mockResolvedValue([{ name: "ORD-1", city: "Tiruppur" }, { name: "ORD-2", city: "Erode" }])
		const root = await mountList({ ...config, searchAllValues: true })
		const input = root.querySelector("input[type=search]")
		input.value = "trpr"
		input.dispatchEvent(new Event("input"))
		await flush()

		expect([...root.querySelectorAll("tbody tr")].map((row) => row.textContent.trim())).toEqual(["ORD-1"])
	})

	it("asks the next page window without a new count, and Reload counts again", async () => {
		const root = await mountList()

		root.querySelector("[aria-label='Next page']").click()
		await flush()
		expect(tab.api.mock.calls[1][0]).toMatchObject({ start: 20, page_length: 20 })
		expect(tab.count).toHaveBeenCalledTimes(1)

		root.querySelector("[aria-label='Reload']").click()
		await flush()
		expect(tab.api.mock.calls[2][0]).toMatchObject({ start: 20 })
		expect(tab.count).toHaveBeenCalledTimes(2)
		expect(fetch).not.toHaveBeenCalled()
	})

	it("shows exports, filters and reload as labelled icon buttons, as Fusion's XLSX and PDF", async () => {
		config.export = { formats: ["xlsx", "pdf"] }
		try {
			const root = await mountList()
			const labels = [...root.querySelectorAll("[data-icon-button]")].map((button) => button.getAttribute("aria-label"))
			expect(labels).toEqual(["XLSX", "PDF", "Reload"])
			expect(root.querySelector("[data-icon-button]").textContent.trim()).toBe("")
		} finally {
			delete config.export
		}
	})

	it("hands a server-built export (`export.download`) the list's filters and sort, under its own label", async () => {
		const download = vi.fn().mockResolvedValue()
		config.export = { label: "Download Excel", download }
		config.filters = [{ fieldname: "city", label: "City", type: "data" }]
		tab.api.mockResolvedValue([{ name: "ORD-1" }])
		downloadTable.mockClear()
		try {
			const root = await mountList(config, "/orders?city=Erode")
			const button = root.querySelector("[data-export-format='xlsx']")
			expect(button.getAttribute("aria-label")).toBe("Download Excel")
			button.click()
			await flush()
			expect(download).toHaveBeenCalledWith({ filters: [["city", "like", "%Erode%"]], order_by: "creation desc", fileFormat: "xlsx" })
			expect(downloadTable).not.toHaveBeenCalled()
		} finally {
			delete config.export
			config.filters = []
		}
	})

	it("keeps a list's filters next to the search box; the search matches the loaded rows' shown values", async () => {
		config.columns = [{ fieldname: "name", label: "Order" }, { fieldname: "city", label: "City" }]
		config.filters = [{ fieldname: "name", label: "Order", type: "data" }]
		tab.api.mockResolvedValue([{ name: "ORD-1", city: "Erode" }, { name: "ORD-2", city: "Salem" }])
		try {
			const root = await mountList()
			expect(root.querySelector("[data-column-filter]")).toBeNull()
			const search = root.querySelector("input[type=search]")
			search.value = "slm"
			search.dispatchEvent(new Event("input"))
			await flush()
			expect([...root.querySelectorAll("tbody tr")].map((row) => row.textContent)).toEqual([expect.stringContaining("ORD-2")])
		} finally {
			config.columns = [{ fieldname: "name", label: "Order" }]
			config.filters = []
		}
	})

	it("shows the totals footer with the shown-of-total count, even before any row matches", async () => {
		config.totals = [{ fieldname: "no_of_cartons", label: "Total Cartons", labelColumn: "name" }]
		config.footerCount = "index"
		config.columns = [{ fieldname: "index", label: "S.No", type: "index" }, { fieldname: "name", label: "Slip" }]
		tab.api.mockResolvedValue([{ name: "PS-1", no_of_cartons: 3 }, { name: "PS-2", no_of_cartons: 4 }])
		try {
			const root = await mountList()
			expect(root.querySelector("[data-list-totals]").textContent).toMatch(/2 of 2\s*Total Cartons: 7/)
			tab.api.mockResolvedValue([])
			root.querySelector("[aria-label='Reload']").click()
			await flush()
			expect(root.querySelector("[data-list-totals]").textContent).toContain("Total Cartons: 0")
		} finally {
			delete config.totals
			delete config.footerCount
			config.columns = [{ fieldname: "name", label: "Order" }]
		}
	})

	it("keeps a disabled export icon on an empty list and shows the footer below the empty message", async () => {
		config.export = { formats: ["xlsx"] }
		config.totals = [{ fieldname: "no_of_cartons", label: "Total Cartons", labelColumn: "name" }]
		tab.api.mockResolvedValue([])
		try {
			const root = await mountList()
			expect(root.querySelector("[data-export-format='xlsx']").disabled).toBe(true)
			const empty = root.querySelector("[data-list-empty]")
			const totals = root.querySelector("[data-list-totals]")
			expect(empty.closest("tbody")).not.toBeNull()
			expect(empty.compareDocumentPosition(totals) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
		} finally {
			delete config.export
			delete config.totals
		}
	})

	it("exports only searched LR rows with their serial on the loaded second page", async () => {
		const root = await mountList({ ...config, preserveIndex: true, columns: [{ fieldname: "index", label: "S.No", type: "index" }, ...config.columns], export: { searched: true, sheetTitle: "LR Entry Report" } })
		tab.api.mockResolvedValue([{ name: "PAGE-2-A" }, { name: "PAGE-2-B" }])
		root.querySelector("[aria-label='Next page']").click()
		await flush()
		const input = root.querySelector("input[type=search]")
		input.value = "PAGE-2-B"
		input.dispatchEvent(new Event("input"))
		await flush()
		expect(root.querySelector("tbody").textContent).toContain("22PAGE-2-B")
		root.querySelector("[data-export-format='xlsx']").click()
		await flush()
		expect(downloadTable).toHaveBeenLastCalledWith(expect.objectContaining({
			rows: [{ name: "PAGE-2-B" }], rowNumbers: [22], sheetTitle: "LR Entry Report",
		}))
		input.value = "no-match"
		input.dispatchEvent(new Event("input"))
		await flush()
		expect(root.querySelector("[data-export-format='xlsx']").disabled).toBe(true)
	})

	it("numbers customer pages from their offset and renumbers the searched page", async () => {
		tab.count.mockResolvedValue(79)
		tab.api.mockResolvedValue(rows(50))
		const root = await mountList({
			...config,
			pageRowNumbers: true,
			pageLengths: [50],
			columns: [{ fieldname: "index", label: "S.No", type: "index" }, ...config.columns],
		})
		tab.api.mockResolvedValue([{ name: "PAGE-2-A" }, { name: "PAGE-2-B" }])
		root.querySelector("[aria-label='Next page']").click()
		await flush()
		expect(tab.api.mock.lastCall[0].start).toBe(50)
		expect(root.querySelector("tbody").textContent).toContain("51PAGE-2-A")
		expect(root.querySelector("tbody").textContent).toContain("52PAGE-2-B")
		const input = root.querySelector("input[type=search]")
		input.value = "PAGE-2-B"
		input.dispatchEvent(new Event("input"))
		await flush()
		expect(root.querySelector("tbody").textContent).toContain("51PAGE-2-B")
	})

	it("retains order selection through search and refresh, then clears it on a new filter", async () => {
		const root = await mountList({
			...config,
			selectable: () => true,
			preserveSelectionOnReload: true,
			filterBar: true,
			filters: [{ fieldname: "name", label: "Order", type: "data" }],
		})
		const selected = root.querySelector("[aria-label='Select ORD-1']")
		selected.checked = true
		selected.dispatchEvent(new Event("change"))
		await flush()
		const search = root.querySelector("input[type=search]")
		search.value = "ORD-1"
		search.dispatchEvent(new Event("input"))
		await flush()
		root.querySelector("[aria-label='Reload']").click()
		await flush()
		expect(root.querySelector("[aria-label='Select ORD-1']").checked).toBe(true)
		root.querySelector("input[placeholder='Order']").value = "ORD-1"
		root.querySelector("input[placeholder='Order']").dispatchEvent(new Event("input"))
		await flush()
		root.querySelector("[data-filter-bar]").dispatchEvent(new Event("submit"))
		await flush()
		expect(root.querySelector("[aria-label='Select ORD-1']").checked).toBe(false)
	})

	it("refuses a tab that has no list API", () => {
		expect(() => validateListConfig({ ...config, tabs: [{ key: "all", count: () => 0 }] })).toThrow(/list API/)
	})
})
