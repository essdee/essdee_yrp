// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { createApp, h, nextTick } from "vue"
import { createPinia } from "pinia"
import {
	addAssetPhoto,
	addNewFixedAsset,
	clearAssetResult,
	createAssetMovement,
	deleteAssetPhoto,
	deleteFixedAssetImage,
	getAssetLocationAssets,
	getAssetVerification,
	saveAssetResult,
	setAssetThumbnailFromPhoto,
	uploadFixedAssetImage,
} from "@/api/audit"
import { saveFile } from "@/utils/download"
import FixedAssetLocationPage from "./FixedAssetLocationPage.vue"

vi.mock("@/api/audit", () => ({
	getAssetVerification: vi.fn(),
	getAssetLocationAssets: vi.fn(),
	saveAssetResult: vi.fn(),
	clearAssetResult: vi.fn(),
	createAssetMovement: vi.fn(),
	addAssetPhoto: vi.fn(),
	deleteAssetPhoto: vi.fn(),
	setAssetThumbnailFromPhoto: vi.fn(),
	addNewFixedAsset: vi.fn(),
	uploadFixedAssetImage: vi.fn(),
	deleteFixedAssetImage: vi.fn(),
	addAuditComment: vi.fn(),
	editAuditComment: vi.fn(),
	deleteAuditComment: vi.fn(),
}))
vi.mock("@/utils/download", () => ({ saveFile: vi.fn() }))
vi.mock("reka-ui", async (importOriginal) => {
	const actual = await importOriginal()
	const { h: renderEl, inject, provide, ref: makeRef } = await import("vue")
	const KEY = Symbol("popover")
	return {
		...actual,
		PopoverRoot: {
			props: ["open"],
			emits: ["update:open"],
			setup(props, { emit, slots }) {
				const local = makeRef(Boolean(props.open))
				const isOpen = () => (props.open !== undefined ? props.open : local.value)
				const setOpen = (v) => {
					local.value = v
					emit("update:open", v)
				}
				provide(KEY, { isOpen, setOpen })
				return () => renderEl("div", { "data-popover-root": "" }, slots.default?.())
			},
		},
		PopoverTrigger: {
			setup(_props, { attrs, slots }) {
				const ctx = inject(KEY)
				return () =>
					renderEl(
						"button",
						{
							...attrs,
							type: "button",
							onClick: (e) => {
								attrs.onClick?.(e)
								ctx.setOpen(!ctx.isOpen())
							},
						},
						slots.default?.(),
					)
			},
		},
		PopoverPortal: { setup: (_p, { slots }) => () => slots.default?.() },
		PopoverContent: {
			setup(_props, { attrs, slots }) {
				const ctx = inject(KEY)
				return () => (ctx.isOpen() ? renderEl("div", attrs, slots.default?.()) : null)
			},
		},
	}
})
vi.mock("@/components/ui/LinkInput.vue", () => ({
	default: {
		props: ["modelValue", "doctype", "label", "queryKey", "disabled"],
		emits: ["update:modelValue"],
		setup: (props, { emit, attrs }) => () =>
			h("input", {
				...attrs,
				"data-link-doctype": props.doctype,
				value: props.modelValue,
				disabled: props.disabled,
				onInput: (e) => emit("update:modelValue", e.target.value),
			}),
	},
}))
vi.mock("@/api/notify", () => ({ notifyError: vi.fn() }))
const push = vi.fn()
vi.mock("vue-router", () => ({ useRoute: () => ({ params: { name: "EYP-AV-2026-0001", location: "ZZ Fabric Store" } }), useRouter: () => ({ push }) }))
vi.mock("@/components/ui/Dialog.vue", () => ({
	default: {
		props: ["open", "title", "description", "size"],
		setup: (props, { slots }) => () =>
			props.open === false
				? null
				: h("section", { "data-dialog-mock": "", "data-title": props.title, "data-dialog-size": props.size }, [
						slots["header-extra"]?.(),
						slots.default?.(),
						slots.actions?.(),
					]),
	},
}))
const handlers = {}
const socket = {
	connected: true,
	on: vi.fn((event, handler) => (handlers[event] = handler)),
	off: vi.fn((event) => delete handlers[event]),
}
vi.mock("@/realtime/socket", () => ({ acquireSocket: vi.fn(() => socket), releaseSocket: vi.fn() }))
const live = vi.hoisted(() => ({}))
vi.mock("@/realtime/useDoctypeUpdates", () => ({ useDoctypeUpdates: (doctype, onChange, options) => (live[doctype] = { onChange, options }) }))

const asset = (item, code, extra = {}) => ({
	item,
	asset: code,
	asset_code: code,
	fixed_asset_code: `FA-${code}`,
	asset_name: `Machine ${code}`,
	asset_type: "Plant & Machinery",
	asset_status: "Active",
	mapping_status: "Mapped",
	sub_unit: "ZZ Unit",
	current_location: "ZZ Fabric Store",
	description: "",
	image: "",
	make: "ZZ Make",
	model: "ZZ-100",
	serial_no: `SN-${code}`,
	qty: 1,
	result: "",
	new_location: null,
	condition: "",
	tag_check: "",
	found_qty: null,
	qty_diff: 0,
	remark: null,
	checked_by: "",
	checked_by_name: "",
	checked_on: null,
	photo: null,
	photos: [],
	comments: [],
	...extra,
})
const VERIFICATION = (status = "Open") => ({
	name: "EYP-AV-2026-0001",
	title: "Dec 2026",
	status,
	verification_date: "2026-12-11",
	locations: [{ location: "ZZ Fabric Store", total: 2, found: 1, not_found: 0, moved: 0, pending: 1 }],
})
const ASSETS = () => [
	asset("ROW-1", "ZZ-LOC-FA-M-001", { result: "Found", condition: "Running", found_qty: 1, checked_by_name: "Auditor One" }),
	asset("ROW-2", "ZZ-LOC-FA-M-002", { qty: 3 }),
]

let app, container
const flush = async () => {
	for (let index = 0; index < 8; index++) await nextTick()
}
const $ = (selector) => container.querySelector(selector)
const card = (item) => $(`[data-fixed-asset=${item}]`)

async function render(verification = VERIFICATION(), assets = ASSETS()) {
	getAssetVerification.mockResolvedValue(verification)
	getAssetLocationAssets.mockResolvedValue(assets)
	container = document.createElement("div")
	document.body.append(container)
	app = createApp(FixedAssetLocationPage).use(createPinia())
	app.mount(container)
	await flush()
}

beforeEach(() => vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] }))

afterEach(() => {
	app?.unmount()
	container?.remove()
	vi.clearAllMocks()
	vi.useRealTimers()
})

describe("Fixed asset location page (Tiles + Verification Dialog)", () => {
	it("renders clean scannable outer tiles in responsive mobile/desktop grid with zero inline status buttons", async () => {
		await render()
		expect(getAssetLocationAssets).toHaveBeenCalledWith("EYP-AV-2026-0001", "ZZ Fabric Store", "")
		expect($("[data-fixed-asset-location-name]").textContent.trim()).toBe("ZZ Fabric Store")
		expect($("[data-fixed-asset-location-page] header").textContent).toContain("1/2 checked")

		// Default active tab is Not Processed with live counts and NO status filter chips
		expect($('[data-fixed-asset-tab="not_processed"]').getAttribute("aria-selected")).toBe("true")
		expect($('[data-fixed-asset-tab="processed"]').getAttribute("aria-selected")).toBe("false")
		expect($('[data-fixed-asset-tab-count="not_processed"]').textContent.trim()).toBe("1")
		expect($('[data-fixed-asset-tab-count="processed"]').textContent.trim()).toBe("1")
		expect($("[data-fixed-asset-status-filters]")).toBeNull()

		// Responsive tile grid: 1-col mobile, 2-col md, 3-col xl
		const grid = $("[data-fixed-asset-grid]")
		expect(grid.classList.contains("grid-cols-1")).toBe(true)
		expect(grid.classList.contains("md:grid-cols-2")).toBe(true)
		expect(grid.classList.contains("xl:grid-cols-3")).toBe(true)

		// Outer tile is clean: shows code, name, asset type, make/model, S/N, qty, Pending pill — NO instant status buttons
		const tile = card("ROW-2")
		expect(tile).not.toBeNull()
		expect(card("ROW-1")).toBeNull()
		expect(tile.querySelector("[data-fixed-asset-code]").textContent.trim()).toBe("ZZ-LOC-FA-M-002")
		expect(tile.querySelector("[data-fixed-asset-type]").textContent.trim()).toBe("Plant & Machinery")
		expect(tile.querySelector("[data-fixed-asset-result]").textContent.trim()).toBe("Pending")
		expect(tile.querySelector("[data-verify-result-option]")).toBeNull()
		expect($("[data-fixed-asset-verify-dialog]")).toBeNull()

		// Switch to Processed tab: ROW-1 appears and status filter pills render
		$('[data-fixed-asset-tab="processed"]').click()
		await flush()
		expect($("[data-fixed-asset-status-filters]")).not.toBeNull()
		expect(card("ROW-1")).not.toBeNull()
		expect(card("ROW-2")).toBeNull()
		expect(card("ROW-1").querySelector("[data-fixed-asset-make]").textContent).toBe("ZZ Make · ZZ-100")
		expect(card("ROW-1").querySelector("[data-fixed-asset-result]").textContent.trim()).toBe("Found")
		expect(container.textContent).not.toMatch(/vendor|invoice/i)
	})

	it("opens dialog on tile click, keeps draft status local until Save, supports editing + photos, and moves tile ONLY on Save", async () => {
		const rows = ASSETS()
		getAssetLocationAssets.mockImplementation(() => Promise.resolve(rows.map((r) => ({ ...r, photos: [...r.photos] }))))
		getAssetVerification.mockResolvedValue(VERIFICATION())
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(FixedAssetLocationPage).use(createPinia())
		app.mount(container)
		await flush()

		addAssetPhoto.mockImplementation(async (_name, item, file) => {
			const target = rows.find((r) => r.item === item)
			target.photos.push({ file: "FILE-NEW", file_url: "/private/files/new.jpg", file_name: file.name, owner_name: "Auditor" })
			return { ...target }
		})
		saveAssetResult.mockImplementation(async (_name, item, values) => {
			const target = rows.find((r) => r.item === item)
			Object.assign(target, {
				result: values.result,
				condition: values.condition,
				tag_check: values.tag_check,
				found_qty: values.found_qty,
				remark: values.remark,
				...(values.corrections || {}),
			})
			return { ...target }
		})

		// Click outer tile -> opens Verification Dialog (no API call!)
		card("ROW-2").click()
		await flush()
		expect($("[data-fixed-asset-verify-dialog]")).not.toBeNull()
		expect(saveAssetResult).not.toHaveBeenCalled()
		// Pending item has no Clear Verification button yet, but has Transfer & Save
		expect($("[data-verify-clear]")).toBeNull()
		expect($("[data-verify-transfer]")).not.toBeNull()
		expect($("[data-verify-save]")).not.toBeNull()

		// Select Found inside dialog -> highlights locally, does NOT save or move the tile!
		$('[data-verify-result-option="Found"]').click()
		await flush()
		expect($('[data-verify-result-option="Found"]').getAttribute("aria-pressed")).toBe("true")
		expect(saveAssetResult).not.toHaveBeenCalled()
		expect(card("ROW-2")).not.toBeNull()
		expect($('[data-fixed-asset-tab-count="not_processed"]').textContent.trim()).toBe("1")

		// Edit verification fields + asset metadata inside the dialog
		const condition = $("[data-verify-condition]")
		condition.value = "Idle"
		condition.dispatchEvent(new Event("change"))
		const qty = $("[data-verify-found-qty]")
		qty.value = "2"
		qty.dispatchEvent(new Event("input"))
		const remark = $("[data-verify-remark]")
		remark.value = "Checked motor belt"
		remark.dispatchEvent(new Event("input"))
		const editName = $("[data-verify-edit-name]")
		editName.value = "Updated Lockstitch"
		editName.dispatchEvent(new Event("input"))
		const editSerial = $("[data-verify-edit-serial]")
		editSerial.value = "SN-FIXED-99"
		editSerial.dispatchEvent(new Event("input"))
		const editDesc = $("[data-verify-edit-description]")
		editDesc.value = "Serviced in Dec"
		editDesc.dispatchEvent(new Event("input"))
		await flush()

		// Attach a Camera proof photo while dialog is open -> reloads asset WITHOUT wiping unsaved draft edits!
		const proofCam = $("[data-verify-proof-camera-input]")
		const camFile = new File(["img"], "cam.jpg", { type: "image/jpeg" })
		Object.defineProperty(proofCam, "files", { value: [camFile], configurable: true })
		proofCam.dispatchEvent(new Event("change"))
		await flush()
		expect(addAssetPhoto).toHaveBeenCalledWith("EYP-AV-2026-0001", "ROW-2", camFile)
		// Draft status & remark stay preserved after photo upload reload!
		expect($('[data-verify-result-option="Found"]').getAttribute("aria-pressed")).toBe("true")
		expect($("[data-verify-remark]").value).toBe("Checked motor belt")
		expect($("[data-fixed-asset-verify-dialog]")).not.toBeNull()

		// NOW click Save -> persists BOTH verification & asset edits, closes dialog, moves tile to Processed!
		$("[data-verify-save]").click()
		await flush()
		expect(saveAssetResult).toHaveBeenCalledWith("EYP-AV-2026-0001", "ROW-2", {
			result: "Found",
			new_location: undefined,
			condition: "Idle",
			tag_check: "",
			found_qty: 2,
			remark: "Checked motor belt",
			corrections: {
				asset_name: "Updated Lockstitch",
				serial_no: "SN-FIXED-99",
				description: "Serviced in Dec",
			},
		})
		expect($("[data-fixed-asset-verify-dialog]")).toBeNull()
		expect(card("ROW-2")).toBeNull()
		expect($('[data-fixed-asset-tab-count="not_processed"]').textContent.trim()).toBe("0")
		expect($('[data-fixed-asset-tab-count="processed"]').textContent.trim()).toBe("2")
	})

	it("keeps asset in Not Processed when saving details-only edits without selecting a status", async () => {
		const rows = [asset("ROW-2", "ZZ-LOC-FA-M-002", { qty: 1 })]
		getAssetLocationAssets.mockImplementation(() => Promise.resolve(rows.map((r) => ({ ...r }))))
		getAssetVerification.mockResolvedValue(VERIFICATION())
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(FixedAssetLocationPage).use(createPinia())
		app.mount(container)
		await flush()

		saveAssetResult.mockImplementation(async (_name, item, values) => {
			const target = rows.find((r) => r.item === item)
			Object.assign(target, { result: values.result || "", remark: values.remark, ...(values.corrections || {}) })
			return { ...target }
		})

		card("ROW-2").click()
		await flush()
		const editMake = $("[data-verify-edit-make]")
		editMake.value = "Juki"
		editMake.dispatchEvent(new Event("input"))
		await flush()

		$("[data-verify-save]").click()
		await flush()
		expect(saveAssetResult).toHaveBeenCalledWith(
			"EYP-AV-2026-0001",
			"ROW-2",
			expect.objectContaining({
				result: "",
				corrections: { make: "Juki" },
			}),
		)
		// Stays in Not Processed!
		expect(card("ROW-2")).not.toBeNull()
		expect($('[data-fixed-asset-tab-count="not_processed"]').textContent.trim()).toBe("1")
		expect($('[data-fixed-asset-tab-count="processed"]').textContent.trim()).toBe("0")
	})

	it("supports Moved target location inside dialog and Transfer DC workflow", async () => {
		const rows = [asset("ROW-2", "ZZ-LOC-FA-M-002", { qty: 3 })]
		getAssetLocationAssets.mockImplementation(() => Promise.resolve(rows.map((r) => ({ ...r }))))
		getAssetVerification.mockResolvedValue(VERIFICATION())
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(FixedAssetLocationPage).use(createPinia())
		app.mount(container)
		await flush()

		saveAssetResult.mockImplementation(async (_name, item, values) => {
			const target = rows.find((r) => r.item === item)
			Object.assign(target, { result: values.result, new_location: values.new_location })
			return { ...target }
		})
		createAssetMovement.mockResolvedValue({ name: "FA-DC-2026-0010", status: "In Transit" })

		// Open dialog, pick Moved -> inline Location picker appears, Save disabled until location picked
		card("ROW-2").click()
		await flush()
		$('[data-verify-result-option="Moved"]').click()
		await flush()
		const locInput = $("[data-verify-new-location]")
		expect(locInput).not.toBeNull()
		expect(locInput.getAttribute("data-link-doctype")).toBe("Location")
		expect($("[data-verify-save]").disabled).toBe(true)
		expect(card("ROW-2")).not.toBeNull()

		locInput.value = "ZZ Cutting Floor"
		locInput.dispatchEvent(new Event("input"))
		await flush()
		expect($("[data-verify-save]").disabled).toBe(false)
		$("[data-verify-save]").click()
		await flush()
		expect(saveAssetResult).toHaveBeenCalledWith(
			"EYP-AV-2026-0001",
			"ROW-2",
			expect.objectContaining({ result: "Moved", new_location: "ZZ Cutting Floor" }),
		)

		// Moved to Processed > Moved
		expect(card("ROW-2")).toBeNull()
		$('[data-fixed-asset-tab="processed"]').click()
		await flush()
		expect($('[data-fixed-asset-status-count="Moved"]').textContent.trim()).toBe("1")
		expect(card("ROW-2").querySelector("[data-fixed-asset-new-location]").textContent).toContain("ZZ Cutting Floor")

		// Open dialog again and click Transfer -> raises Transfer DC pre-filled with this asset
		card("ROW-2").click()
		await flush()
		$("[data-verify-transfer]").click()
		await flush()
		expect($("[data-verify-transfer-form]")).not.toBeNull()
		const targetInput = $("[data-transfer-target-location]")
		targetInput.value = "ZZ Packing Room"
		targetInput.dispatchEvent(new Event("input"))
		const reasonInput = $("[data-transfer-reason]")
		reasonInput.value = "Relocation"
		reasonInput.dispatchEvent(new Event("input"))
		await flush()
		$("[data-transfer-submit]").click()
		await flush()
		expect(createAssetMovement).toHaveBeenCalledWith({
			purpose: "Internal Transfer",
			source_location: "ZZ Fabric Store",
			target_location: "ZZ Packing Room",
			receiver_name: "",
			reason: "Relocation",
			remarks: "",
			items: [{ asset: "ZZ-LOC-FA-M-002", qty: 3 }],
		})
	})

	it("clears verification from inside the dialog and moves tile cleanly from Processed back to Not Processed", async () => {
		const rows = [
			asset("ROW-1", "ZZ-LOC-FA-M-001", { result: "Found", condition: "Running", found_qty: 1, checked_by_name: "Auditor One" }),
		]
		getAssetLocationAssets.mockImplementation(() => Promise.resolve(rows.map((r) => ({ ...r }))))
		getAssetVerification.mockResolvedValue(VERIFICATION())
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(FixedAssetLocationPage).use(createPinia())
		app.mount(container)
		await flush()

		clearAssetResult.mockImplementation(async (_name, item) => {
			const target = rows.find((r) => r.item === item)
			Object.assign(target, { result: "", new_location: null, condition: "", tag_check: "", remark: "", checked_by: "", checked_by_name: "" })
			return { ...target }
		})

		// Switch to Processed tab and open ROW-1
		$('[data-fixed-asset-tab="processed"]').click()
		await flush()
		expect($('[data-fixed-asset-tab-count="processed"]').textContent.trim()).toBe("1")
		expect($('[data-fixed-asset-tab-count="not_processed"]').textContent.trim()).toBe("0")
		card("ROW-1").click()
		await flush()

		// Clear Verification shows inline confirmation bar, then calls clearAssetResult
		$("[data-verify-clear]").click()
		await flush()
		expect($("[data-verify-clear-confirm-bar]")).not.toBeNull()
		$("[data-verify-clear-confirm]").click()
		await flush()

		expect(clearAssetResult).toHaveBeenCalledWith("EYP-AV-2026-0001", "ROW-1")
		expect($("[data-fixed-asset-verify-dialog]")).toBeNull()
		expect($('[data-fixed-asset-tab-count="processed"]').textContent.trim()).toBe("0")
		expect($('[data-fixed-asset-tab-count="not_processed"]').textContent.trim()).toBe("1")
		expect(card("ROW-1")).toBeNull()

		// Back in Not Processed tab -> ROW-1 is visible with Pending status
		$('[data-fixed-asset-tab="not_processed"]').click()
		await flush()
		expect(card("ROW-1")).not.toBeNull()
		expect(card("ROW-1").querySelector("[data-fixed-asset-result]").textContent.trim()).toBe("Pending")
	})

	it("renders all status filter pills inside Processed only, filters tiles, and composes cleanly with search", async () => {
		const dataset = [
			asset("ROW-P1", "FA-001", { result: "" }),
			asset("ROW-P2", "FA-002", { result: "Pending" }),
			asset("ROW-F1", "FA-003", { result: "Found", asset_name: "Juki Sewing" }),
			asset("ROW-M1", "FA-004", { result: "Moved", new_location: "ZZ Cutting Floor", asset_name: "Brother Overlock" }),
			asset("ROW-N1", "FA-005", { result: "Not Found", asset_name: "Juki Cutter" }),
			asset("ROW-D1", "FA-006", { result: "Damaged / Scrap", asset_name: "Old Press" }),
		]
		getAssetVerification.mockResolvedValue(VERIFICATION())
		getAssetLocationAssets.mockImplementation((_n, _l, txt = "") => {
			const q = txt.toLowerCase()
			return Promise.resolve(
				q
					? dataset.filter((a) => `${a.asset_code} ${a.asset_name} ${a.serial_no}`.toLowerCase().includes(q))
					: dataset,
			)
		})
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(FixedAssetLocationPage).use(createPinia())
		app.mount(container)
		await flush()

		expect($('[data-fixed-asset-tab-count="not_processed"]').textContent.trim()).toBe("2")
		expect($('[data-fixed-asset-tab-count="processed"]').textContent.trim()).toBe("4")
		expect($("[data-fixed-asset-status-filters]")).toBeNull()

		$('[data-fixed-asset-tab="processed"]').click()
		await flush()
		const pills = [...container.querySelectorAll("[data-fixed-asset-status-filter]")]
		expect(pills.map((el) => el.getAttribute("data-fixed-asset-status-filter"))).toEqual([
			"All",
			"Found",
			"Moved",
			"Not Found",
			"Damaged / Scrap",
		])
		expect($('[data-fixed-asset-status-count="All"]').textContent.trim()).toBe("4")
		expect($('[data-fixed-asset-status-count="Moved"]').textContent.trim()).toBe("1")

		$('[data-fixed-asset-status-filter="Moved"]').click()
		await flush()
		expect(card("ROW-M1")).not.toBeNull()
		expect(card("ROW-F1")).toBeNull()

		$('[data-fixed-asset-status-filter="Found"]').click()
		await flush()
		const search = $("[data-fixed-asset-search]")
		search.value = "Juki"
		search.dispatchEvent(new Event("input"))
		await flush()
		vi.advanceTimersByTime(300)
		await flush()
		expect($('[data-fixed-asset-tab-count="processed"]').textContent.trim()).toBe("2")
		expect(card("ROW-F1")).not.toBeNull()
		expect(card("ROW-N1")).toBeNull()
	})

	it("supports thumbnail zoom from outer tile and full Camera + Gallery thumbnail/proof photo management inside dialog", async () => {
		const assetsWithPhotos = [
			asset("ROW-1", "ZZ-LOC-FA-M-001", {
				image: "/private/files/main.jpg",
				photos: [
					{ file: "FILE-1", file_url: "/private/files/p1.jpg", file_name: "p1.jpg", owner_name: "Auditor One" },
					{ file: "FILE-2", file_url: "/private/files/p2.jpg", file_name: "p2.jpg", owner_name: "Auditor One" },
				],
			}),
		]
		await render(VERIFICATION(), assetsWithPhotos)
		deleteAssetPhoto.mockResolvedValue({})
		setAssetThumbnailFromPhoto.mockResolvedValue({})
		deleteFixedAssetImage.mockResolvedValue({})
		uploadFixedAssetImage.mockResolvedValue({})
		addAssetPhoto.mockResolvedValue({})
		saveFile.mockResolvedValue()

		// Outer tile shows proof count & tapping thumbnail zooms WITHOUT opening verify dialog
		expect(card("ROW-1").querySelector("[data-fixed-asset-proof-count]").textContent).toContain("2 photos")
		card("ROW-1").querySelector("[data-fixed-asset-thumbnail]").click()
		await flush()
		expect($("[data-fixed-asset-verify-dialog]")).toBeNull()
		expect($("[data-asset-photo-viewer-img]").getAttribute("src")).toBe("/private/files/main.jpg")
		$("[data-asset-photo-download]").click()
		await flush()
		expect(saveFile).toHaveBeenCalledWith("/private/files/main.jpg", "main.jpg")
		$("[data-asset-photo-close]").click()
		await flush()

		// Open verify dialog -> Camera + Gallery hidden inputs stably mounted (never sr-only)
		card("ROW-1").click()
		await flush()
		const thumbCam = $("[data-verify-thumbnail-camera-input]")
		const thumbGal = $("[data-verify-thumbnail-gallery-input]")
		const proofCam = $("[data-verify-proof-camera-input]")
		const proofGal = $("[data-verify-proof-gallery-input]")
		for (const el of [thumbCam, thumbGal, proofCam, proofGal]) {
			expect(el.classList.contains("hidden")).toBe(true)
			expect(el.classList.contains("sr-only")).toBe(false)
		}
		expect([thumbCam.getAttribute("capture"), thumbGal.hasAttribute("capture")]).toEqual(["environment", false])
		expect([proofCam.getAttribute("capture"), proofGal.hasAttribute("capture"), proofGal.multiple]).toEqual(["environment", false, true])

		// Upload thumbnail from gallery + delete thumbnail
		const thumbFile = new File(["t"], "thumb.jpg", { type: "image/jpeg" })
		Object.defineProperty(thumbGal, "files", { value: [thumbFile], configurable: true })
		thumbGal.dispatchEvent(new Event("change"))
		await flush()
		expect(uploadFixedAssetImage).toHaveBeenCalledWith("ZZ-LOC-FA-M-001", thumbFile)

		$("[data-verify-thumbnail-delete]").click()
		await flush()
		expect(deleteFixedAssetImage).toHaveBeenCalledWith("ZZ-LOC-FA-M-001")

		// Proof photo popover: View, Set as thumbnail, Delete
		$('[data-verify-proof-item="FILE-2"] [data-verify-proof-trigger]').click()
		await flush()
		$("[data-verify-proof-set-main]").click()
		await flush()
		expect(setAssetThumbnailFromPhoto).toHaveBeenCalledWith("EYP-AV-2026-0001", "ROW-1", {
			file: "FILE-2",
			file_url: "/private/files/p2.jpg",
		})

		$('[data-verify-proof-item="FILE-1"] [data-verify-proof-trigger]').click()
		await flush()
		$("[data-verify-proof-delete]").click()
		await flush()
		expect(deleteAssetPhoto).toHaveBeenCalledWith("EYP-AV-2026-0001", "ROW-1", {
			file: "FILE-1",
			file_url: "/private/files/p1.jpg",
		})

		// Comments widget present inside dialog
		expect($("[data-fixed-asset-verify-dialog] [data-audit-comments]")).not.toBeNull()
	})

	it("handles Add New Asset (Camera + Gallery) and live Socket.IO updates", async () => {
		const rows = [asset("ROW-2", "ZZ-LOC-FA-M-002", { qty: 1 })]
		getAssetLocationAssets.mockImplementation(() => Promise.resolve(rows.map((r) => ({ ...r }))))
		getAssetVerification.mockResolvedValue(VERIFICATION())
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(FixedAssetLocationPage).use(createPinia())
		app.mount(container)
		await flush()

		addNewFixedAsset.mockImplementation(async () => {
			const created = asset("ROW-NEW", "ZZ-LOC-FA-M-099", { result: "Found", condition: "Running", found_qty: 1 })
			rows.push(created)
			return created
		})

		$("[data-fixed-asset-add-new]").click()
		await flush()
		const newCam = $("[data-new-asset-photo]")
		const newGal = $("[data-new-asset-photo-gallery-input]")
		expect([newCam.getAttribute("capture"), newGal.hasAttribute("capture")]).toEqual(["environment", false])
		expect(newCam.classList.contains("hidden") && newGal.classList.contains("hidden")).toBe(true)

		const typeInput = $("[data-new-asset-type]")
		typeInput.value = "Plant & Machinery"
		typeInput.dispatchEvent(new Event("input"))
		const nameInput = $("[data-new-asset-name]")
		nameInput.value = "New Overlock"
		nameInput.dispatchEvent(new Event("input"))
		Object.defineProperty(newCam, "files", { value: [new File(["img"], "new.jpg", { type: "image/jpeg" })], configurable: true })
		newCam.dispatchEvent(new Event("change"))
		await flush()

		$("[data-new-asset-submit]").click()
		await flush()
		expect($('[data-fixed-asset-tab-count="processed"]').textContent.trim()).toBe("1")

		// Live update for another location is ignored; this location reloads
		const callsBefore = getAssetLocationAssets.mock.calls.length
		handlers.fixed_asset_verification_update({ name: "EYP-AV-2026-0001", location: "ZZ Cutting Floor" })
		vi.advanceTimersByTime(300)
		await flush()
		expect(getAssetLocationAssets).toHaveBeenCalledTimes(callsBefore)

		handlers.fixed_asset_verification_update({ name: "EYP-AV-2026-0001", location: "ZZ Fabric Store" })
		vi.advanceTimersByTime(300)
		await flush()
		expect(getAssetLocationAssets).toHaveBeenCalledTimes(callsBefore + 1)
		expect(live["EYP Asset Verification"].options.name()).toBe("EYP-AV-2026-0001")
	})

	it("queues and persists BOTH Item Thumbnail and multiple Verification Proof Photos when adding a new asset", async () => {
		const rows = [asset("ROW-2", "ZZ-LOC-FA-M-002", { qty: 1 })]
		getAssetLocationAssets.mockImplementation(() => Promise.resolve(rows.map((r) => ({ ...r }))))
		getAssetVerification.mockResolvedValue(VERIFICATION())
		container = document.createElement("div")
		document.body.append(container)
		app = createApp(FixedAssetLocationPage).use(createPinia())
		app.mount(container)
		await flush()

		addNewFixedAsset.mockResolvedValue(
			asset("ROW-NEW-2", "ZZ-LOC-FA-M-100", { result: "Found", condition: "Running", found_qty: 1 }),
		)
		uploadFixedAssetImage.mockResolvedValue({ name: "ZZ-LOC-FA-M-100", image: "/private/files/thumb.jpg" })
		addAssetPhoto.mockResolvedValue({})

		$("[data-fixed-asset-add-new]").click()
		await flush()

		const thumbCam = $("[data-new-asset-thumb-camera-input]")
		const thumbGal = $("[data-new-asset-thumb-gallery-input]")
		const proofCam = $("[data-new-asset-photo]")
		const proofGal = $("[data-new-asset-photo-gallery-input]")
		for (const el of [thumbCam, thumbGal, proofCam, proofGal]) {
			expect(el.classList.contains("hidden")).toBe(true)
			expect(el.classList.contains("sr-only")).toBe(false)
		}
		expect([thumbCam.getAttribute("capture"), thumbGal.hasAttribute("capture")]).toEqual(["environment", false])
		expect([proofCam.getAttribute("capture"), proofGal.hasAttribute("capture"), proofGal.multiple]).toEqual(["environment", false, true])

		const typeInput = $("[data-new-asset-type]")
		typeInput.value = "Plant & Machinery"
		typeInput.dispatchEvent(new Event("input"))
		const nameInput = $("[data-new-asset-name]")
		nameInput.value = "Brother Juki"
		nameInput.dispatchEvent(new Event("input"))

		// Queue Item Thumbnail
		const thumbFile = new File(["t"], "item-thumb.jpg", { type: "image/jpeg" })
		Object.defineProperty(thumbGal, "files", { value: [thumbFile], configurable: true })
		thumbGal.dispatchEvent(new Event("change"))
		await flush()
		expect($("[data-new-asset-thumb-name]").textContent).toContain("item-thumb.jpg")

		// Queue 3 Verification Proof Photos via multi-select gallery, then remove 1 before Save
		const p1 = new File(["p1"], "proof-1.jpg", { type: "image/jpeg" })
		const p2 = new File(["p2"], "proof-2.jpg", { type: "image/jpeg" })
		const p3 = new File(["p3"], "proof-3.jpg", { type: "image/jpeg" })
		Object.defineProperty(proofGal, "files", { value: [p1, p2, p3], configurable: true })
		proofGal.dispatchEvent(new Event("change"))
		await flush()
		expect($('[data-new-asset-proof-preview="proof-1.jpg"]')).not.toBeNull()
		expect($('[data-new-asset-proof-preview="proof-2.jpg"]')).not.toBeNull()
		expect($('[data-new-asset-proof-preview="proof-3.jpg"]')).not.toBeNull()

		$('[data-new-asset-proof-remove="proof-2.jpg"]').click()
		await flush()
		expect($('[data-new-asset-proof-preview="proof-2.jpg"]')).toBeNull()

		// Save persists primary proof (p1), dedicated Thumbnail (thumbFile), and remaining proof (p3) BEFORE reloading!
		$("[data-new-asset-submit]").click()
		await flush()
		expect(addNewFixedAsset).toHaveBeenCalledWith(expect.objectContaining({ asset_name: "Brother Juki", file: p1 }))
		expect(uploadFixedAssetImage).toHaveBeenCalledWith("ZZ-LOC-FA-M-100", thumbFile)
		expect(addAssetPhoto).toHaveBeenCalledTimes(1)
		expect(addAssetPhoto).toHaveBeenCalledWith("EYP-AV-2026-0001", "ROW-NEW-2", p3)
		expect($("[data-add-new-asset-form]")).toBeNull()
	})

	it("moves a thumbnail-only new asset photo to the asset instead of keeping a second copy", async () => {
		await render(VERIFICATION(), [asset("ROW-2", "ZZ-LOC-FA-M-002", { qty: 1 })])
		addNewFixedAsset.mockResolvedValue(
			asset("ROW-NEW-3", "ZZ-LOC-FA-M-101", {
				result: "Found",
				photos: [{ file: "FILE-NEW", file_url: "/private/files/only-thumb.jpg", file_name: "only-thumb.jpg" }],
			}),
		)
		setAssetThumbnailFromPhoto.mockResolvedValue({})

		$("[data-fixed-asset-add-new]").click()
		await flush()
		const typeInput = $("[data-new-asset-type]")
		typeInput.value = "Plant & Machinery"
		typeInput.dispatchEvent(new Event("input"))
		const nameInput = $("[data-new-asset-name]")
		nameInput.value = "Thumb Only"
		nameInput.dispatchEvent(new Event("input"))
		const thumbFile = new File(["t"], "only-thumb.jpg", { type: "image/jpeg" })
		const thumbGal = $("[data-new-asset-thumb-gallery-input]")
		Object.defineProperty(thumbGal, "files", { value: [thumbFile], configurable: true })
		thumbGal.dispatchEvent(new Event("change"))
		await flush()

		$("[data-new-asset-submit]").click()
		await flush()
		expect(addNewFixedAsset).toHaveBeenCalledWith(expect.objectContaining({ asset_name: "Thumb Only", file: thumbFile }))
		expect(setAssetThumbnailFromPhoto).toHaveBeenCalledWith("EYP-AV-2026-0001", "ROW-NEW-3", { file: "FILE-NEW" })
		expect(uploadFixedAssetImage).not.toHaveBeenCalled()
	})

	it("shows only real proof files: a stored photo address without a file adds no tile", async () => {
		await render(VERIFICATION(), [asset("ROW-1", "ZZ-LOC-FA-M-001", { photo: "/private/files/stale.jpg", photos: [] })])
		expect(card("ROW-1").querySelector("[data-fixed-asset-proof-count]")).toBeNull()

		card("ROW-1").click()
		await flush()
		expect($("[data-fixed-asset-verify-dialog]")).not.toBeNull()
		expect(document.querySelectorAll("[data-verify-proof-item]").length).toBe(0)
	})

	it("opens dialog in read-only mode when verification is closed and preserves mobile scroll containment", async () => {
		await render(VERIFICATION("Closed"))
		expect($("[data-fixed-asset-readonly]")).not.toBeNull()

		// Mobile scroll containment safeguards on root page
		const page = $("[data-fixed-asset-location-page]")
		const header = page.querySelector("header")
		const scroller = page.querySelector("main")
		expect(page.classList.contains("relative")).toBe(true)
		expect(page.classList.contains("overflow-hidden")).toBe(true)
		expect(page.classList.contains("min-h-0")).toBe(true)
		expect(header.classList.contains("shrink-0")).toBe(true)
		expect(scroller.classList.contains("relative")).toBe(true)
		expect(scroller.classList.contains("min-h-0")).toBe(true)
		expect(scroller.classList.contains("overflow-y-auto")).toBe(true)
		expect(scroller.classList.contains("overscroll-contain")).toBe(true)

		// Opening tile shows read-only dialog with no Save / Clear / Transfer / file inputs
		card("ROW-2").click()
		await flush()
		expect($("[data-fixed-asset-verify-dialog]")).not.toBeNull()
		expect($("[data-verify-save]")).toBeNull()
		expect($("[data-verify-clear]")).toBeNull()
		expect($("[data-verify-transfer]")).toBeNull()
		expect($("[data-verify-proof-camera-input]")).toBeNull()
		expect($('[data-verify-result-option="Found"]').disabled).toBe(true)
	})
})
