import { defineAsyncComponent, defineComponent, h } from "vue"

const page = { policy: "pages.fabricBills" }
const FabricBillList = defineAsyncComponent(() => import("@/components/fabric-bills/FabricBillList.vue"))
const FabricBillFormDialog = () => import("@/components/fabric-bills/FabricBillFormDialog.vue")
const FabricBillDetail = () => import("@/components/fabric-bills/FabricBillDetail.vue")
const listOf = (status) => defineComponent({ name: `FabricBills${status}`, render: () => h(FabricBillList, { status }) })

/** Fabric Users photograph fabric bills on the phone; a bill closes when its Work Order is submitted. */
export const fabricBillsWorkspace = {
	key: "fabric-bills",
	path: "fabric-bills",
	label: "Fabric Bill",
	title: "Fabric Bill",
	subtitle: "Bills with lots, process, supplier and photos",
	description: "Capture fabric bills",
	icon: "receipt",
	gate: page,
	frame: { tabSize: "md", tabInset: "narrow", contentInset: "none" },
	actions: [{ key: "create", label: "Create", icon: "plus", to: { name: "fabric-bill-create" }, access: page }],
	routes: [
		{ path: "create", name: "fabric-bill-create", component: FabricBillFormDialog, meta: { access: page } },
		{ path: ":name/edit", name: "fabric-bill-edit", component: FabricBillFormDialog, meta: { access: page } },
		{ path: ":name", name: "fabric-bill-detail", component: FabricBillDetail, meta: { access: page } },
	],
	tabs: [
		{ key: "unclosed", label: "Unclosed Bill", type: "component", component: listOf("Unclosed"), access: page, default: true },
		{ key: "closed", label: "Closed Bill", type: "component", component: listOf("Closed"), access: page },
	],
}
