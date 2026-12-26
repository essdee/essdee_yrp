import { createPinia, setActivePinia } from "pinia"
import { beforeEach, describe, expect, it } from "vitest"
import { getServerArgs, parseListQuery } from "@/components/list/query"
import { listConfigs } from "@/config/lists"
import { packingSlipsWorkspace } from "@/config/workspaces/packing-slips"
import { getVisibleTabs } from "@/config/workspaces/tabs"
import { useBootStore } from "@/stores/boot"
import { getDispatchError, getManifestActions, getManifestForm, toInputDatetime } from "./manifest"
import { getReprintError } from "./workflow"

const manifests = listConfigs["pickup-manifests"]
const complete = {
	vehicle_no: "TN01",
	warehouse_dispatched_date: "2026-10-08",
	vehicle_intime: "2026-10-08T09:00",
	vehicle_outtime: "2026-10-08T10:00",
	driver_contact: "900",
	driver_name: "Ravi",
}

describe("pickup manifests", () => {
	beforeEach(() => setActivePinia(createPinia()))

	it("sits between Invoiced and Dispatched, with the packed and carton reports last", () => {
		expect(packingSlipsWorkspace.tabs.map((tab) => tab.label)).toEqual([
			"Draft", "Packing Initiated", "Packing Completed", "Invoiced", "Manifested", "Dispatched", "Delivered", "All Packing Slip", "Datewise Item Packed", "Daily Carton Count",
		])
		const tab = packingSlipsWorkspace.tabs.find((item) => item.key === "manifested")
		expect(tab.list).toBe(manifests)
		expect(tab.detailPath).toBe("manifest/:name")
	})

	it("lists Fusion's columns and filters Status by docstatus", () => {
		expect(manifests.columns.map((column) => column.label)).toEqual([
			"Manifest", "Created At", "Vehicle Number", "Warehouse Dispatched At", "Cartons", "Status",
		])
		const state = parseListQuery(manifests, { docstatus: "1" }, { fixedTab: "all" })
		expect(getServerArgs(manifests, state)).toMatchObject({ filters: [["docstatus", "=", "1"]], order_by: "creation desc", page_length: 200 })
		expect(manifests.filters[0].format("2")).toBe("Cancelled")
	})

	it("validates dispatch in Fusion's order with its messages", () => {
		expect(getDispatchError({ ...complete, vehicle_no: " " })).toEqual(["Required", "Vehicle number is required"])
		expect(getDispatchError({ ...complete, driver_name: "", driver_contact: "" })).toEqual(["Required", "Driver contact is required"])
		expect(getDispatchError({ ...complete, vehicle_intime: "2026-10-08T11:00" })).toEqual(["Invalid Time", "Vehicle out-time must be after in-time"])
		expect(getDispatchError(complete)).toBeNull()
	})

	it("fills the form from the server's datetimes", () => {
		expect(toInputDatetime("2026-10-08 09:05:00")).toBe("2026-10-08T09:05")
		expect(getManifestForm({ vehicle_no: "TN01", vehicle_intime: "2026-10-08 09:05:00" })).toMatchObject({ vehicle_no: "TN01", vehicle_intime: "2026-10-08T09:05", remarks: "" })
	})

	it("offers Update, Dispatch and Cancel on Draft manifests by policy", () => {
		const draft = { status: "Draft" }
		expect(getManifestActions(draft, () => true)).toEqual(["dispatch", "cancel"])
		expect(getManifestActions(draft, () => true, 1)).toEqual(["update", "dispatch", "cancel"])
		expect(getManifestActions(draft, (key) => key.endsWith("dispatchManifest"))).toEqual(["dispatch"])
		expect(getManifestActions({ status: "Dispatched" }, () => true, 1)).toEqual([])
	})

	it("needs a reason, and remarks for Other, before a reprint request", () => {
		expect(getReprintError({ reason: "" })).toEqual(["Required", "Select a reprint reason"])
		expect(getReprintError({ reason: "Other(Mention in Remarks)", remarks: " " })).toEqual(["Required", "Enter reprint remarks"])
		expect(getReprintError({ reason: "Printer Issue" })).toBeNull()
	})

	it("shows Manifested only with its policy and manifest read, Datewise Item Packed when the server runs it", () => {
		const boot = useBootStore()
		boot.permissions = { "YRP Delivery Note": { read: true }, "EYP Pickup Manifest": { read: true } }
		boot.policy = ["pages.packingSlips"]
		const keys = () => getVisibleTabs(packingSlipsWorkspace).map((tab) => tab.key)
		expect(keys()).not.toContain("manifested")
		expect(keys()).not.toContain("datewise_item_packed")
		boot.policy = ["pages.packingSlips", "components.packingSlipTabs.manifested"]
		boot.permissions["YRP Delivery Note"].report = true
		expect(keys()).not.toContain("datewise_item_packed")
		boot.reports = ["datewise-item-packed"]
		expect(keys()).toEqual(expect.arrayContaining(["manifested", "dispatched", "datewise_item_packed"]))
	})
})
